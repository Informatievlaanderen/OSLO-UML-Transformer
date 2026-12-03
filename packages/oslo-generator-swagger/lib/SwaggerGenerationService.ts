import type { IService } from '@oslo-flanders/core';
import {
  QuadStore,
  ns,
  Logger,
  ServiceIdentifier,
  isStandardDatatype,
  getApplicationProfileLabel,
  getApplicationProfileDefinition,
  getApplicationProfileUsageNote,
  getMinCount,
  getMaxCount,
  OutputFormat,
  ensureOutputDirectory,
  findAllAttributes,
  toPascalCase,
  toCamelCase,
  DataTypes,
  isEnumeration,
} from '@oslo-flanders/core';
import * as path from 'path';
import { writeFile } from 'fs/promises';
import * as yaml from 'js-yaml';
import type * as RDF from '@rdfjs/types';
import { inject, injectable } from 'inversify';
import { SwaggerGenerationServiceConfiguration } from './config/SwaggerGenerationServiceConfiguration';
import {
  SwaggerRoot,
  SwaggerInfoContact,
  SwaggerInfoLicense,
  Schema,
} from './types/Swagger';
import { mapProperties } from './enums/Properties';

const FILE_EXTENSIONS: Record<string, string> = {
  [OutputFormat.Json]: '.json',
  [OutputFormat.Yaml]: '.yaml',
};

@injectable()
export class SwaggerGenerationService implements IService {
  public readonly logger: Logger;
  public readonly configuration: SwaggerGenerationServiceConfiguration;
  public readonly store: QuadStore;

  public constructor(
    @inject(ServiceIdentifier.Logger) logger: Logger,
    @inject(ServiceIdentifier.Configuration)
    config: SwaggerGenerationServiceConfiguration,
    @inject(ServiceIdentifier.QuadStore) store: QuadStore,
  ) {
    this.logger = logger;
    this.configuration = config;
    this.store = store;
  }

  private getProblemdetailsContent(): any {
    return {
      [OutputFormat.JsonProblem]: {
        schema: {
          $ref: '#/components/schemas/Problemdetail',
        },
      },
    };
  }

  private getProblemdetailsLink(label: string): any {
    return {
      'Problemdetail.type': {
        operationId: `${label}GET`,
        parameters: {
          type: `$response.body#/type`,
        },
        description:
          'De waarde van het attribuut `type` kan gebruikt worden om het gerefereerde object van het type `Problemdetail` op te halen.',
      },
    };
  }

  private getContact(): SwaggerInfoContact | undefined {
    /* If no contact information is provided, the whole block may not appear */
    if (
      !this.configuration.contactName &&
      !this.configuration.contactURL &&
      !this.configuration.contactEmail
    )
      return undefined;

    return {
      name: this.configuration.contactName,
      url: this.configuration.contactURL,
      email: this.configuration.contactEmail,
    };
  }

  private getLicense(): SwaggerInfoLicense | undefined {
    /* If no license information is provided, the whole block may not appear */
    if (!this.configuration.licenseName && !this.configuration.licenseURL)
      return undefined;

    return {
      name: this.configuration.licenseName,
      url: this.configuration.licenseURL,
    };
  }

  /* The schema already exists in the model. This would mean that there are identical labels, which isn't ideal
  https://vlaamseoverheid.atlassian.net/browse/DATAST-2249?atlOrigin=eyJpIjoiMWYyZjVmOTFhMWExNDc4MmIwMGQxNjhkMjJmN2NhZGUiLCJwIjoiaiJ9
  */
  private schemaExists(schema: Schema, label: string): boolean {
    if (schema[label]) {
      this.logger.warn(
        `[SwaggerGenerationService]: Schema already exists for the label (${label}) and will be overwritten.`,
      );
    }
    return !!schema[label];
  }

  /**
 * Recursively collects all descendant class labels of a given class.
 * This ensures that OpenAPI oneOf discriminators include grandchildren
 * and deeper descendants, not just direct subclasses.
 * @param classId The root class to start collecting from.
 * @returns An array of PascalCase class labels of all descendants.
 */
  private collectSubclasses(classId: RDF.Term): string[] {
    const subclasses: string[] = [];
    const visited = new Set<string>();

    const walk = (node: RDF.Term): void => {
      if (visited.has(node.value)) return;
      visited.add(node.value);

      for (const subclassId of this.store.findSubjects(
        ns.rdfs('subClassOf'),
        node,
      )) {
        const subclassLabel = getApplicationProfileLabel(
          subclassId,
          this.store,
          this.configuration.language,
        )?.value;

        if (!subclassLabel) {
          console.error(
            `Unable to retrieve subclass label of ${subclassId}`,
          );
          continue;
        }

        const label = toPascalCase(subclassLabel);
        if (!subclasses.includes(label)) {
          subclasses.push(label);
        }

        walk(subclassId);
      }
    };

    walk(classId);
    return subclasses;
  }

  public async init(): Promise<void> {
    return this.store.addQuadsFromFile(this.configuration.input);
  }

  public async run(): Promise<void> {
    /* Create schemas and links once, then write for each output format */
    const schemas: any = this.createSchemas();
    const links: any = this.configuration.disableLinks
      ? {}
      : this.createLinks();

    /* Create self-standing referenceable components */
    const components: any = {
      openapi: this.configuration.versionSwagger,
      info: {
        title: `Components of ${this.configuration.title}`,
        description: this.configuration.description,
        contact: this.getContact(),
        license: this.getLicense(),
        version: this.configuration.versionAPI,
      },
      components: {
        schemas,
        ...(Object.keys(links).length > 0 ? { links } : {}),
      },
    };

    /* Create embedded (self-contained) variant with all $ref resolved inline */
    const embeddedComponents: any = this.configuration.generateEmbedded
      ? this.resolveRefs(components, schemas)
      : undefined;

    /* Create Swagger endpoint paths as example */
    const swagger = this.createSwagger(schemas, links);

    /* Only append the language suffix when the generated language differs from the primary language */
    const languageSuffix =
      this.configuration.language === this.configuration.primaryLanguage
        ? ''
        : `_${this.configuration.language}`;

    for (const format of this.configuration.outputFormat) {
      const ext = FILE_EXTENSIONS[format] ?? '.json';

      for (const label of Object.keys(schemas))
        await this.writeOutput(
          format,
          schemas[label],
          `swagger/components/schemas/${label}${languageSuffix}${ext}`,
        );

      for (const label of Object.keys(links))
        await this.writeOutput(
          format,
          links[label],
          `swagger/components/links/${label}${languageSuffix}${ext}`,
        );

      await this.writeOutput(
        format,
        components,
        `swagger/components${languageSuffix}${ext}`,
      );
      if (embeddedComponents) {
        await this.writeOutput(
          format,
          embeddedComponents,
          `swagger/_embedded${languageSuffix}${ext}`,
        );
      }
      await this.writeOutput(
        format,
        swagger,
        `swagger/example${languageSuffix}${ext}`,
      );
    }
  }

  public createSwagger(schemas: any, links: any = {}): Object {
    const swagger: SwaggerRoot = {
      openapi: this.configuration.versionSwagger,
      info: {
        title: this.configuration.title,
        description: this.configuration.description,
        contact: this.getContact(),
        license: this.getLicense(),
        version: this.configuration.versionAPI,
      },
      servers: [
        {
          url: this.configuration.baseURL,
          description: 'Basis URL',
        },
      ],
      paths: {},
    };
    const hasRootClasses =
      this.store.findSubjects(ns.rdf('type'), ns.oslo('RootClass')).length > 0;

    /* Create endpoint for each Class which is marked as RootClass, if none, generate all */
    for (const classId of this.store.findSubjects(
      ns.rdf('type'),
      ns.owl('Class'),
    )) {
      if (hasRootClasses && !this.store.isRootClass(classId)) continue;

      /* Abstract classes should never be materialized as endpoint */
      if (this.store.isAbstractClass(classId)) continue;

      const filteredLinks: any = {};
      let label = getApplicationProfileLabel(
        classId,
        this.store,
        this.configuration.language,
      )?.value;
      const definition = getApplicationProfileDefinition(
        classId,
        this.store,
        this.configuration.language,
      )?.value;
      const usageNote = getApplicationProfileUsageNote(
        classId,
        this.store,
        this.configuration.language,
      )?.value;

      if (!label) {
        this.logger.error(`Unknown class label for ${classId.value}`);
        continue;
      }
      /* Class labels should be always pascal cased */
      label = toPascalCase(label);

      /* If a class is excluded via configuration, stop here */
      if (this.configuration.excludeClasses.includes(label)) {
        continue;
      }

      /* Only keep links which are related to the class */
      for (const key of Object.keys(links)) {
        if (key.startsWith(`${label}.`)) filteredLinks[key] = links[key];
      }

      /* Create an endpoint for each object to have PURIs for each object */
      swagger.paths[`/id/${label}/{id}`] = {
        get: {
          summary: definition,
          description: usageNote,
          operationId: `${label}GET`,
          parameters: [
            {
              name: 'id',
              required: true,
              in: 'path',
              description: `Identificator van een ${label} object.`,
              schema: {
                type: 'string',
              },
            },
          ],
          responses: {
            200: {
              description: `${label} object gevonden.`,
              content: {
                [OutputFormat.JsonLd]: {
                  schema: {
                    $ref: `#/components/schemas/${label}`,
                  },
                },
              },
              ...(Object.keys(filteredLinks).length > 0
                ? { links: filteredLinks }
                : {}),
            },
            /* Error codes follow the RFC 7807 */
            400: {
              description: 'Invalid data supplied.',
              content: this.getProblemdetailsContent(),
              links: this.getProblemdetailsLink(label),
            },
            401: {
              description: 'Invalid authorization.',
              content: this.getProblemdetailsContent(),
              links: this.getProblemdetailsLink(label),
            },
            403: {
              description: 'Authentication failed.',
              content: this.getProblemdetailsContent(),
              links: this.getProblemdetailsLink(label),
            },
            404: {
              description: 'Resource not found.',
              content: this.getProblemdetailsContent(),
              links: this.getProblemdetailsLink(label),
            },
            412: {
              description: 'Pre-condition failed.',
              content: this.getProblemdetailsContent(),
              links: this.getProblemdetailsLink(label),
            },
            500: {
              description: 'Unexpected Server Error.',
              content: this.getProblemdetailsContent(),
              links: this.getProblemdetailsLink(label),
            },
            502: {
              description: 'Bad Gateway.',
              content: this.getProblemdetailsContent(),
              links: this.getProblemdetailsLink(label),
            },
            503: {
              description: 'Service unavailable.',
              content: this.getProblemdetailsContent(),
              links: this.getProblemdetailsLink(label),
            },
            504: {
              description: 'Gateway Timeout.',
              content: this.getProblemdetailsContent(),
              links: this.getProblemdetailsLink(label),
            },
          },
        },
      };
    }

    /* Inline schemas */
    swagger.components = {
      schemas: {},
    };

    /* Add minimal ProblemDetail in case it is not present, but needed for example Swagger */
    swagger.components.schemas['Problemdetail'] = {
      title: 'Problemdetail',
      type: 'object',
      description:
        'Meer gedetailleerde beschrijving van de fout in een HTTP response.',
      properties: {
        type: {
          type: 'string',
          format: 'uri',
        },
        title: {
          type: 'string',
        },
        status: {
          type: 'integer',
          format: 'int64',
        },
        detail: {
          type: 'string',
        },
        instance: {
          type: 'string',
          format: 'uri',
        },
      },
    };

    for (const schemaLabel of Object.keys(schemas))
      swagger.components.schemas[schemaLabel] = schemas[schemaLabel];

    return swagger;
  }

  public createSchemas(): Object {
    const schemas: Schema = {};

    /* Create schema for each enumeration */
    for (const enumId of this.store.getEnumerations()) {
      let label = getApplicationProfileLabel(
        enumId,
        this.store,
        this.configuration.language,
      )?.value;

      if (!label) {
        this.logger.error(`Unknown enum label for ${enumId.value}`);
        continue;
      }

      /* Class labels should be always pascal cased */
      label = toPascalCase(label);

      this.schemaExists(schemas, label);

      /* Enumerations only get properties when they have attributes, such as the SKOS Concept attributes added by the converter */
      const attributeIds: RDF.Term[] = findAllAttributes(
        enumId,
        [],
        this.store,
        this.logger,
      );

      if (attributeIds.length === 0) {
        schemas[label] = {
          title: label,
          type: 'object',
          description: `Enumeratie van ${label}`,
          properties: {
            '@id': {
              type: 'string',
              format: 'uri',
            },
          },
          required: ['@id'],
        };
        continue;
      }

      const { properties: attributes, required: requiredAttributes } =
        this.createProperties(label, attributeIds, schemas);

      schemas[label] = {
        title: label,
        type: 'object',
        description: `Enumeratie van ${label}`,
        properties: {
          '@id': {
            type: 'string',
            format: 'uri',
          },
          /* As for classes, so the type-scoped JSON-LD context of the enumeration applies */
          '@type': {
            type: 'string',
            description: `Object type (klasse ${label})`,
            pattern: `^${label}\$`,
          },
          ...attributes,
        },
        required: ['@type', ...requiredAttributes],
      };
    }

    /* Create schema for each Class and Datatype */
    for (const classId of [
      ...this.store.findSubjects(ns.rdf('type'), ns.owl('Class')),
      ...this.store.findSubjects(ns.rdf('type'), ns.rdfs('Datatype')),
    ]
      // Extra filter to exclude all the enumerations since these are mentioned twice in the intermedairy format under enums and classes
      .filter((val) => !isEnumeration(this.store, val))) {
      const assignedUri = this.store.getAssignedUri(classId);

      /* Primitive datatypes may not be generated */
      if (assignedUri && [...DataTypes.values()].includes(assignedUri.value))
        continue;

      /* Abstract classes may not be generated to avoid that they are instantiated */
      if (this.store.isAbstractClass(classId)) continue;

      let label = getApplicationProfileLabel(
        classId,
        this.store,
        this.configuration.language,
      )?.value;
      const definition = getApplicationProfileDefinition(
        classId,
        this.store,
        this.configuration.language,
      )?.value;

      /* Get all attributes in a recursive manner for inheritance */
      let attributeIds: RDF.Term[] = [];
      attributeIds = findAllAttributes(
        classId,
        attributeIds,
        this.store,
        this.logger,
      );

      if (!label) {
        this.logger.error(`Unknown class label for ${classId.value}`);
        continue;
      }
      /* Class labels should be always pascal cased */
      label = toPascalCase(label);

      /* If a class is excluded via configuration, stop here */
      if (this.configuration.excludeClasses.includes(label)) {
        continue;
      }

      const { properties: attributes, required: requiredAttributes } =
        this.createProperties(label, attributeIds, schemas);

      /* Root classes require a @context property, add it here if needed */
      let context = {};
      if (this.store.isRootClass(classId)) {
        context = {
          '@context': {
            type: 'string',
            description:
              'URI of the JSON-LD versioned context file for this response.',
            pattern: `^${this.configuration.contextURL}$`.replace(/\//g, '\\/'),
          },
        };
      }

      this.schemaExists(schemas, label);
      /* Create components for each schema */
      schemas[label] = {
        title: label,
        type: 'object',
        description: definition,
        properties: {
          '@id': {
            type: 'string',
            format: 'uri',
          },
          /* Do not allow double typing for strict validation and problems with Swagger tooling (discriminator keyword) */
          '@type': {
            type: 'string',
            description: `Object type (klasse ${label})`,
            pattern: `^${label}\$`,
          },
          ...attributes,
          ...context,
        },
        required: ['@type', ...requiredAttributes],
      };
    }

    return schemas;
  }

  /**
   * Creates the Swagger properties for the attributes of a class or enumeration
   * @returns the properties, and the labels of the properties that are required
   */
  private createProperties(
    label: string,
    attributeIds: RDF.Term[],
    schemas: Schema,
  ): { properties: any; required: string[] } {
    const attributeProperties: any = {};
    const required: string[] = [];

    /* Find all attributes for object */
    for (const attributeId of attributeIds) {
      let attributeLabel = getApplicationProfileLabel(
        attributeId,
        this.store,
        this.configuration.language,
      )?.value;
      const attributeMinCount = getMinCount(attributeId, this.store);
      const attributeMaxCount = getMaxCount(attributeId, this.store);
      const attributeRangeId = this.store.getRange(attributeId);
      const attributeDomainId = this.store.getDomain(attributeId);
      const attributeDefinition = getApplicationProfileDefinition(
        attributeId,
        this.store,
        this.configuration.language,
      )?.value;
      const attributeUsageNote = getApplicationProfileUsageNote(
        attributeId,
        this.store,
        this.configuration.language,
      )?.value;

      if (!attributeLabel) {
        this.logger.error(`Unknown label for attribute ${attributeId.value}`);
        continue;
      }
      /* Attribute labels should be always camel cased */
      attributeLabel = toCamelCase(attributeLabel);

      // Addition for the `excludeProperties` flag to remove any reference to an excluded property
      const classNameWithPropertyName = `${label}.${attributeLabel}`;
      if (
        this.configuration.excludeProperties.includes(classNameWithPropertyName)
      ) {
        continue;
      }

      if (!attributeRangeId) {
        this.logger.error(`Unknown range for attribute ${attributeId.value}`);
        continue;
      }

      if (!attributeDomainId) {
        this.logger.error(`Unknown domain for attribute ${attributeId.value}`);
        continue;
      }

      const attributeDatatypeId =
        this.store.getAssignedUri(attributeRangeId)?.value;
      let attributeDatatypeLabel = getApplicationProfileLabel(
        attributeRangeId,
        this.store,
        this.configuration.language,
      )?.value;

      if (!attributeDatatypeId || !attributeDatatypeLabel) {
        this.logger.error(
          `Unknown datatype for attribute ${attributeId.value}`,
        );
        continue;
      }
      attributeDatatypeLabel = toPascalCase(attributeDatatypeLabel);

      const attributeDatatypeAbstract =
        this.store.isAbstractClass(attributeRangeId);

      /* Attribute datatypes may have a super class assigned, but any subclass of this super class must be allowed.
       * Collect all descendants recursively, because OpenAPI only goes 1 level deep with oneOf discriminators.
       * Without recursion, grandchildren like AfstammingDalendeLijn (child of Afstamming, child of Persoonsrelatie)
       * would be missing from the oneOf of the Persoonsrelatie property. */
      const subclasses = this.collectSubclasses(attributeRangeId);

      /* Cardinality */
      if (!attributeMinCount || !attributeMaxCount) {
        this.logger.error(
          `Unknown cardinality for attribute ${attributeId.value}`,
        );
        continue;
      }

      /* Expanded JSON-LD depends on configuration */
      let expanded = this.configuration.expanded;
      if (this.configuration.excludeClassesExpanded.includes(label)) {
        expanded = false;
      }

      if (
        this.configuration.excludePropertiesExpanded.includes(
          `${label}.${attributeLabel}`,
        )
      ) {
        expanded = false;
      }

      /* Arrays must be introduced into the schema if the max cardinality is 2 or more */
      const description = `${attributeDefinition}${attributeUsageNote ? ' ' + attributeUsageNote : ''}`;
      const properties = mapProperties(
        attributeDatatypeId,
        attributeDatatypeLabel,
        subclasses,
        attributeDatatypeAbstract,
        this.configuration.excludeClasses,
        expanded,
      );

      // If mapProperties returns nothing, the property pointed to an excluded class (this.configuration.excludeClasses)
      if (!properties) {
        continue;
      }

      /* In expanded JSON-LD, @type is optional for literals (e.g. { "@value": "test" }) */
      const requiredProperties = properties
        ? Object.keys(properties).filter(key => key !== '@type')
        : undefined;

      const isPrimitive = [...DataTypes.values()].includes(attributeDatatypeId);
      let item: any;

      if (isPrimitive) {
        /* Wrap primitive property in its own named schema to avoid naming collisions */
        const schemaName = `${label}.${attributeLabel}`;

        if (expanded) {
          schemas[schemaName] = {
            title: schemaName,
            type: 'object',
            description: description,
            properties: properties,
            required: requiredProperties,
          };
        } else {
          schemas[schemaName] = {
            title: schemaName,
            description: description,
            ...properties,
          };
        }
        item = { $ref: `#/components/schemas/${schemaName}` };
      } else {
        item = properties;
      }

      if (attributeMaxCount != '0' && attributeMaxCount != '1') {
        /* minItems must be 1, empty arrays are removed by not including the attribute, even if minCount == 0 */
        attributeProperties[attributeLabel] = {
          type: 'array',
          description: `${description} Lijst van ${attributeDatatypeLabel} items.`,
          items: item,
          minItems: Math.max(parseInt(attributeMinCount), 1),
          maxItems:
            attributeMaxCount == '*' ? undefined : parseInt(attributeMaxCount),
        };
        /* Regular property with a cardinality of [0..0], [0..1], [1..1] */
      } else {
        attributeProperties[attributeLabel] = item;
      }

      /* Only require properties which are not arrays since those have their own cardinality checks */
      if (attributeMinCount == '1') required.push(attributeLabel);
    }

    /* Remove duplicates which may be introduced due to redefine/subsetting in inheritance */
    return {
      properties: attributeProperties,
      required: [...new Set(required)],
    };
  }

  public createLinks(): Object {
    let links: any = {};

    /* Create link for each Class, datatypes are always nested. */
    for (const classId of this.store.findSubjects(
      ns.rdf('type'),
      ns.owl('Class'),
    )) {
      let label = getApplicationProfileLabel(
        classId,
        this.store,
        this.configuration.language,
      )?.value;

      /* Abstract classes may not be instantiated so they cannot have links */
      if (this.store.isAbstractClass(classId)) continue;

      /* Get all attributes in a recursive manner for inheritance */
      let attributeIds: RDF.Term[] = [];
      attributeIds = findAllAttributes(
        classId,
        attributeIds,
        this.store,
        this.logger,
      );

      if (!label) {
        this.logger.error(`Unknown class label for ${classId.value}`);
        continue;
      }
      /* Class labels should be always pascal cased */
      label = toPascalCase(label);

      /* If a class is excluded via configuration, stop here */
      if (this.configuration.excludeClasses.includes(label)) {
        continue;
      }

      /* Find all attributes for object */
      for (const attributeId of attributeIds) {
        let attributeLabel = getApplicationProfileLabel(
          attributeId,
          this.store,
          this.configuration.language,
        )?.value;
        const attributeRangeId = this.store.getRange(attributeId);

        if (!attributeLabel) {
          this.logger.error(`Unknown label for attribute ${attributeId.value}`);
          continue;
        }
        /* Attribute labels should be always camel cased */
        attributeLabel = toCamelCase(attributeLabel);

        // Addition for the `excludeProperties` flag to remove any reference to an excluded property
        const classNameWithPropertyName = `${label}.${attributeLabel}`;
        if (
          this.configuration.excludeProperties.includes(
            classNameWithPropertyName,
          )
        ) {
          continue;
        }

        if (!attributeRangeId) {
          this.logger.error(`Unknown range for attribute ${attributeId.value}`);
          continue;
        }

        const attributeDatatypeId =
          this.store.getAssignedUri(attributeRangeId)?.value;
        let attributeDatatypeLabel = getApplicationProfileLabel(
          attributeRangeId,
          this.store,
          this.configuration.language,
        )?.value;

        if (!attributeDatatypeId || !attributeDatatypeLabel) {
          this.logger.error(
            `Unknown datatype for attribute ${attributeId.value}`,
          );
          continue;
        }
        attributeDatatypeLabel = toPascalCase(attributeDatatypeLabel);

        // Addition for the `excludeClasses` flag to remove any reference to an excluded class
        if (
          this.configuration.excludeClasses.includes(attributeDatatypeLabel)
        ) {
          continue;
        }

        /* Create all possible links for endpoint */
        if (!isStandardDatatype(attributeDatatypeId)) {
          links[`${label}.${attributeLabel}`] = {
            operationId: `${label}GET`,
            parameters: {
              /* Referring to response body always starts with the same prefix */
              id: `$response.body#/${label}.${attributeLabel}/@id`,
            },
            description: `De waarde van het attribuut \`@id\` kan gebruikt worden om het gerefereerde object van het type \`${attributeDatatypeLabel}\` op te halen.`,
          };
        }
      }
    }

    return links;
  }

  public async writeOutput(
    outputFormat: OutputFormat,
    obj: Object,
    outputPath: string,
  ) {
    const isYaml = outputFormat === OutputFormat.Yaml;
    const data = isYaml
      ? yaml.dump(JSON.parse(JSON.stringify(obj)), {
        noRefs: true,
        lineWidth: -1,
      })
      : JSON.stringify(obj, null, 2);
    const filePath = path.join(this.configuration.output, outputPath);

    ensureOutputDirectory(path.dirname(filePath));
    await writeFile(filePath, data);
  }

  /**
   * Create a self-contained copy of the components object where all `$ref`
   * pointers to `#/components/schemas/<name>` are replaced by the actual
   * schema definition inline. Resolves recursively so that nested `$ref`
   * references are also inlined. Circular references are preserved as `$ref`
   * to avoid infinite recursion.
   */
  private resolveRefs(components: any, schemas: any): any {
    const embedded = JSON.parse(JSON.stringify(components));
    const resolving = new Set<string>();

    function walk(obj: any): void {
      if (!obj || typeof obj !== 'object') {
        return;
      }
      if (Array.isArray(obj)) {
        for (let i = 0; i < obj.length; i++) {
          if (obj[i] !== null && typeof obj[i] === 'object' && obj[i].$ref) {
            const match = obj[i].$ref.match(/^#\/components\/schemas\/(.+)$/);
            if (match && schemas[match[1]]) {
              if (resolving.has(match[1])) {
                // Circular reference – keep the $ref as-is
                continue;
              }
              resolving.add(match[1]);
              obj[i] = JSON.parse(JSON.stringify(schemas[match[1]]));
              walk(obj[i]);
              resolving.delete(match[1]);
            }
          } else {
            walk(obj[i]);
          }
        }
      } else {
        for (const key of Object.keys(obj)) {
          if (
            key === '$ref' &&
            typeof obj[key] === 'string' &&
            obj.$ref.startsWith('#/components/schemas/')
          ) {
            continue;
          }
          if (
            obj[key] !== null &&
            typeof obj[key] === 'object' &&
            obj[key].$ref
          ) {
            const match = obj[key].$ref.match(/^#\/components\/schemas\/(.+)$/);
            if (match && schemas[match[1]]) {
              if (resolving.has(match[1])) {
                // Circular reference – keep the $ref as-is
                continue;
              }
              resolving.add(match[1]);
              obj[key] = JSON.parse(JSON.stringify(schemas[match[1]]));
              walk(obj[key]);
              resolving.delete(match[1]);
            }
          } else {
            walk(obj[key]);
          }
        }
      }
    }

    walk(embedded);
    return embedded;
  }
}
