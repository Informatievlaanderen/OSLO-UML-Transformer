/**
 * @group unit
 */
import 'reflect-metadata';
import { rmSync, readFileSync, existsSync } from 'fs';
import { Readable } from 'stream';
import { QuadStore, VoidLogger, OutputFormat } from '@oslo-flanders/core';
import type * as RDF from '@rdfjs/types';
import { DataFactory } from 'rdf-data-factory';
import { rdfParser } from 'rdf-parse';
import * as yaml from 'js-yaml';
import { SwaggerGenerationService } from '../lib/SwaggerGenerationService';
import { kvsInput, kvsOutput } from './data/mockData';

jest.mock('@oslo-flanders/core', () => {
  return {
    ...jest.requireActual('@oslo-flanders/core'),
    createN3Store: jest.fn(),
  };
});

function parseJsonld(data: any): Promise<RDF.Quad[]> {
  const textStream = require('streamify-string')(JSON.stringify(data));

  return new Promise<RDF.Quad[]>((resolve, reject) => {
    const quads: RDF.Quad[] = [];
    rdfParser
      .parse(textStream, { contentType: OutputFormat.JsonLd })
      .on('data', (quad: RDF.Quad) => quads.push(quad))
      .on('error', (error: unknown) => reject(error))
      .on('end', () => resolve(quads));
  });
}

describe('SwaggerGenerationService', () => {
  let store: QuadStore;
  let service: any;
  const df: DataFactory = new DataFactory();
  const logger = new VoidLogger();

  beforeEach(() => {
    store = new QuadStore();
    service = <any>new SwaggerGenerationService(
      logger,
      <any>{
        language: 'nl',
        input: 'data/KVS-Input.json',
        output: 'output',
        title: 'My Title',
        description: 'My Description',
        contextURL: 'http://example.com/context.jsonld',
        baseURL: 'http://example.com/',
        contactName: 'Contact name',
        contactURL: 'http://example.com/contact/',
        contactEmail: 'Contact e-mail',
        licenseName: 'License name',
        licenseURL: 'http://example.com/license/',
        versionAPI: '1.0.0.',
        versionSwagger: '3.0.4',
        outputFormat: [OutputFormat.Json],
        excludeClasses: ['Domicilie'],
        excludeProperties: [
          'GeregistreerdeOrganisatie.voorkeursnaam',
          'PubliekeOrganisatie.voorkeursnaam',
        ],
        primaryLanguage: 'nl',
        expanded: true,
        generateEmbedded: true,
        excludeClassesExpanded: [],
        excludePropertiesExpanded: [],
      },
      store,
    );

    jest.mock('streamify-array', () => {
      return {
        ...jest.requireActual('streamify-array'),
        streamifyArray: jest.fn().mockReturnValue(new Readable()),
      };
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // Cleanup of generated assets based on mock data.
  afterAll(() => {
    rmSync('output', { recursive: true, force: true });
  });

  it('should initialize the quad store in the init function', async () => {
    jest.spyOn(store, 'addQuadsFromFile').mockReturnValue(Promise.resolve());
    await service.init();

    expect(store.addQuadsFromFile).toHaveBeenCalled();
  });

  it('should contain always a ProblemDetail', async () => {
    await service.store.addQuads(await parseJsonld(kvsInput));
    await service.run();

    const swagger = JSON.parse(
      readFileSync('output/swagger/example.json').toString(),
    );

    // The separate primitive schema should exist with the right structure
    const achternaamSchema = swagger.components.schemas['Problemdetail'];
    expect(achternaamSchema).toBeDefined();
    expect(achternaamSchema.type).toBe('object');
    expect(achternaamSchema.properties['type']).toBeDefined();
    expect(achternaamSchema.properties['title']).toBeDefined();
    expect(achternaamSchema.properties['status']).toBeDefined();
    expect(achternaamSchema.properties['detail']).toBeDefined();
    expect(achternaamSchema.properties['instance']).toBeDefined();
  });

  it('should write root files without a language suffix when language equals primaryLanguage', async () => {
    const primaryService = <any>new SwaggerGenerationService(
      logger,
      <any>{
        language: 'nl',
        primaryLanguage: 'nl',
        input: 'data/KVS-Input.json',
        output: 'output-primary',
        title: 'My Title',
        description: 'My Description',
        contextURL: 'http://example.com/context.jsonld',
        baseURL: 'http://example.com/',
        versionAPI: '1.0.0.',
        versionSwagger: '3.0.4',
        outputFormat: [OutputFormat.Json],
        excludeClasses: [],
        excludeProperties: [],
        generateEmbedded: true,
        excludeClassesExpanded: [],
        excludePropertiesExpanded: [],
      },
      store,
    );

    await primaryService.store.addQuads(await parseJsonld(kvsInput));
    await primaryService.run();

    expect(existsSync('output-primary/swagger/example.json')).toBe(true);
    expect(existsSync('output-primary/swagger/components.json')).toBe(true);
    expect(existsSync('output-primary/swagger/_embedded.json')).toBe(true);
    expect(
      existsSync(
        'output-primary/swagger/components/schemas/GeregistreerdPersoon.json',
      ),
    ).toBe(true);

    // No suffixed files should have been written
    expect(existsSync('output-primary/swagger/example_nl.json')).toBe(false);
    expect(existsSync('output-primary/swagger/components_nl.json')).toBe(false);
    expect(existsSync('output-primary/swagger/_embedded_nl.json')).toBe(false);

    rmSync('output-primary', { recursive: true, force: true });
  });

  it('should write files with a language suffix when language differs from primaryLanguage', async () => {
    // The mock data only contains Dutch (nl) labels, so we keep language: 'nl'
    // but set a different primaryLanguage to exercise the suffix logic.
    const translatedService = <any>new SwaggerGenerationService(
      logger,
      <any>{
        language: 'nl',
        primaryLanguage: 'en',
        input: 'data/KVS-Input.json',
        output: 'output-translated',
        title: 'My Title',
        description: 'My Description',
        contextURL: 'http://example.com/context.jsonld',
        baseURL: 'http://example.com/',
        versionAPI: '1.0.0.',
        versionSwagger: '3.0.4',
        outputFormat: [OutputFormat.Json],
        excludeClasses: [],
        excludeProperties: [],
        generateEmbedded: true,
        excludeClassesExpanded: [],
        excludePropertiesExpanded: [],
      },
      store,
    );

    await translatedService.store.addQuads(await parseJsonld(kvsInput));
    await translatedService.run();

    expect(existsSync('output-translated/swagger/example_nl.json')).toBe(true);
    expect(existsSync('output-translated/swagger/components_nl.json')).toBe(
      true,
    );
    expect(existsSync('output-translated/swagger/_embedded_nl.json')).toBe(
      true,
    );
    expect(
      existsSync(
        'output-translated/swagger/components/schemas/GeregistreerdPersoon_nl.json',
      ),
    ).toBe(true);

    // Unsuffixed root files should not have been written
    expect(existsSync('output-translated/swagger/example.json')).toBe(false);
    expect(existsSync('output-translated/swagger/components.json')).toBe(false);
    expect(existsSync('output-translated/swagger/_embedded.json')).toBe(false);

    rmSync('output-translated', { recursive: true, force: true });
  });

  it('should generate a valid Swagger API document in JSON (expanded)', async () => {
    await service.store.addQuads(await parseJsonld(kvsInput));
    await service.run();

    const swagger = JSON.parse(
      readFileSync('output/swagger/example.json').toString(),
    );

    // Excluded class
    expect(swagger.components.schemas.Domicilie).toBeUndefined();
    expect(swagger.components.schemas.GeregistreerdPersoon).toBeDefined();

    // A primitive property should be $ref to a separate dot-notation schema
    const gp = swagger.components.schemas.GeregistreerdPersoon.properties;
    expect(gp.achternaam).toEqual({
      $ref: '#/components/schemas/GeregistreerdPersoon.achternaam',
    });

    // The separate primitive schema should exist with the right structure
    const achternaamSchema =
      swagger.components.schemas['GeregistreerdPersoon.achternaam'];
    expect(achternaamSchema).toBeDefined();
    expect(achternaamSchema.type).toBe('object');
    expect(achternaamSchema.properties['@value']).toBeDefined();
    expect(achternaamSchema.required).toContain('@value');
  });

  it('should not require @type for expanded xsd:dateTime primitives', async () => {
    await service.store.addQuads(await parseJsonld(kvsInput));
    await service.run();

    const swagger = JSON.parse(
      readFileSync('output/swagger/example.json').toString(),
    );

    // Activeringstraject.startdatum uses xsd:dateTime which has @type in PropertiesExpanded
    const startdatumSchema =
      swagger.components.schemas['Activeringstraject.startdatum'];
    expect(startdatumSchema).toBeDefined();
    expect(startdatumSchema.type).toBe('object');
    expect(startdatumSchema.properties['@value']).toBeDefined();
    expect(startdatumSchema.properties['@type']).toBeDefined();
    // @type should NOT be in required (JSON-LD allows { "@value": "test" } without @type)
    expect(startdatumSchema.required).toEqual(['@value']);
    expect(startdatumSchema.required).not.toContain('@type');

    // Activeringstraject.einddatum also uses xsd:dateTime
    const einddatumSchema =
      swagger.components.schemas['Activeringstraject.einddatum'];
    expect(einddatumSchema).toBeDefined();
    expect(einddatumSchema.required).toEqual(['@value']);
    expect(einddatumSchema.required).not.toContain('@type');

    // Deeltraject.startdatum also uses xsd:dateTime
    const deeltrajectStartSchema =
      swagger.components.schemas['Deeltraject.startdatum'];
    expect(deeltrajectStartSchema).toBeDefined();
    expect(deeltrajectStartSchema.required).toEqual(['@value']);
    expect(deeltrajectStartSchema.required).not.toContain('@type');

    // Deeltraject.einddatum also uses xsd:dateTime
    const deeltrajectEindSchema =
      swagger.components.schemas['Deeltraject.einddatum'];
    expect(deeltrajectEindSchema).toBeDefined();
    expect(deeltrajectEindSchema.required).toEqual(['@value']);
    expect(deeltrajectEindSchema.required).not.toContain('@type');

    // Geboorte.datum also uses xsd:dateTime
    const geboorteDatumSchema =
      swagger.components.schemas['Geboorte.datum'];
    expect(geboorteDatumSchema).toBeDefined();
    expect(geboorteDatumSchema.required).toEqual(['@value']);
    expect(geboorteDatumSchema.required).not.toContain('@type');
  });

  it('should not require @type for expanded xsd:string primitives', async () => {
    await service.store.addQuads(await parseJsonld(kvsInput));
    await service.run();

    const swagger = JSON.parse(
      readFileSync('output/swagger/example.json').toString(),
    );

    // GeregistreerdPersoon.achternaam uses xsd:string which has no @type in PropertiesExpanded
    const achternaamSchema =
      swagger.components.schemas['GeregistreerdPersoon.achternaam'];
    expect(achternaamSchema).toBeDefined();
    expect(achternaamSchema.type).toBe('object');
    expect(achternaamSchema.properties['@value']).toBeDefined();
    // xsd:string has no @type in PropertiesExpanded, so only @value should be required
    expect(achternaamSchema.required).toEqual(['@value']);

    // GeregistreerdPersoon.voornaam also uses xsd:string
    const voornaamSchema =
      swagger.components.schemas['GeregistreerdPersoon.voornaam'];
    expect(voornaamSchema).toBeDefined();
    expect(voornaamSchema.required).toEqual(['@value']);

    // Persoon.achternaam also uses xsd:string
    const persoonAchternaamSchema =
      swagger.components.schemas['Persoon.achternaam'];
    expect(persoonAchternaamSchema).toBeDefined();
    expect(persoonAchternaamSchema.required).toEqual(['@value']);

    // Persoon.voornaam also uses xsd:string
    const persoonVoornaamSchema =
      swagger.components.schemas['Persoon.voornaam'];
    expect(persoonVoornaamSchema).toBeDefined();
    expect(persoonVoornaamSchema.required).toEqual(['@value']);
  });

  it('should still require @value and @language for expanded rdf:langString primitives', async () => {
    await service.store.addQuads(await parseJsonld(kvsInput));
    await service.run();

    const swagger = JSON.parse(
      readFileSync('output/swagger/example.json').toString(),
    );

    // Deeltraject.naam uses rdf:langString which has @language instead of @type
    const naamSchema =
      swagger.components.schemas['Deeltraject.naam'];
    expect(naamSchema).toBeDefined();
    expect(naamSchema.type).toBe('object');
    expect(naamSchema.properties['@value']).toBeDefined();
    expect(naamSchema.properties['@language']).toBeDefined();
    // rdf:langString has @language, not @type, so required should be ['@value', '@language']
    expect(naamSchema.required).toEqual(['@value', '@language']);
  });

  it('should generate a valid Swagger API document in JSON (compacted)', async () => {
    const compactedService = <any>new SwaggerGenerationService(
      logger,
      <any>{
        language: 'nl',
        input: 'data/KVS-Input.json',
        output: 'output',
        title: 'My Title',
        description: 'My Description',
        contextURL: 'http://example.com/context.jsonld',
        baseURL: 'http://example.com/',
        contactName: 'Contact name',
        contactURL: 'http://example.com/contact/',
        contactEmail: 'Contact e-mail',
        licenseName: 'License name',
        licenseURL: 'http://example.com/license/',
        versionAPI: '1.0.0.',
        versionSwagger: '3.0.4',
        outputFormat: [OutputFormat.Json],
        excludeClasses: ['Domicilie'],
        excludeProperties: [
          'GeregistreerdeOrganisatie.voorkeursnaam',
          'PubliekeOrganisatie.voorkeursnaam',
        ],
        primaryLanguage: 'nl',
        expanded: false,
        excludeClassesExpanded: ['PubliekeDienstverlening'],
        excludePropertiesExpanded: ['GeregistreerdPersoon.achternaam'],
      },
      store,
    );
    await compactedService.store.addQuads(await parseJsonld(kvsInput));
    await compactedService.run();

    const swagger = JSON.parse(
      readFileSync('output/swagger/example.json').toString(),
    );

    // A primitive property should be $ref to a separate dot-notation schema
    const gp = swagger.components.schemas.GeregistreerdPersoon.properties;
    expect(gp.achternaam).toEqual({
      $ref: '#/components/schemas/GeregistreerdPersoon.achternaam',
    });

    // The primitive schema should not be an object, but a real primitive instead
    const achternaamSchema =
      swagger.components.schemas['GeregistreerdPersoon.achternaam'];
    expect(achternaamSchema).toBeDefined();
    expect(achternaamSchema.type).toBe('string');
  });

  it('should generate a valid Swagger API document in JSON (exclude expansion)', async () => {
    const expandedService = <any>new SwaggerGenerationService(
      logger,
      <any>{
        language: 'nl',
        input: 'data/KVS-Input.json',
        output: 'output',
        title: 'My Title',
        description: 'My Description',
        contextURL: 'http://example.com/context.jsonld',
        baseURL: 'http://example.com/',
        contactName: 'Contact name',
        contactURL: 'http://example.com/contact/',
        contactEmail: 'Contact e-mail',
        licenseName: 'License name',
        licenseURL: 'http://example.com/license/',
        versionAPI: '1.0.0.',
        versionSwagger: '3.0.4',
        outputFormat: [OutputFormat.Json],
        excludeClasses: ['Domicilie'],
        excludeProperties: [
          'GeregistreerdeOrganisatie.voorkeursnaam',
          'PubliekeOrganisatie.voorkeursnaam',
        ],
        primaryLanguage: 'nl',
        expanded: true,
        excludeClassesExpanded: ['PubliekeDienstverlening'],
        excludePropertiesExpanded: ['GeregistreerdPersoon.achternaam'],
      },
      store,
    );
    await expandedService.store.addQuads(await parseJsonld(kvsInput));
    await expandedService.run();

    const swagger = JSON.parse(
      readFileSync('output/swagger/example.json').toString(),
    );

    // A primitive property should be $ref to a separate dot-notation schema
    const gp = swagger.components.schemas.GeregistreerdPersoon.properties;
    expect(gp.achternaam).toEqual({
      $ref: '#/components/schemas/GeregistreerdPersoon.achternaam',
    });

    // The primitive schema should not be an object, but a real primitive instead
    const achternaamSchema =
      swagger.components.schemas['GeregistreerdPersoon.achternaam'];
    expect(achternaamSchema).toBeDefined();
    expect(achternaamSchema.type).toBe('string');

    const publiekeDienstverleningSchema =
      swagger.components.schemas['PubliekeDienstverlening.naam'];
    expect(publiekeDienstverleningSchema).toBeDefined();
    expect(publiekeDienstverleningSchema.type).toBe('object');
    expect(publiekeDienstverleningSchema.properties['@value']).toBeDefined();
    expect(publiekeDienstverleningSchema.properties['@language']).toBeDefined();
    expect(publiekeDienstverleningSchema.required).toEqual(['@value', '@language']);    
  });

  it('should generate a valid Swagger API document in JSON and exclude the defined properties', async () => {
    await service.store.addQuads(await parseJsonld(kvsInput));
    await service.run();

    const swagger = JSON.parse(
      readFileSync('output/swagger/example.json').toString(),
    );

    expect(
      swagger.components.schemas.GeregistreerdeOrganisatie.properties
        .voorkeursnaam,
    ).toBeUndefined();
    expect(
      swagger.components.schemas.PubliekeOrganisatie.properties.voorkeursnaam,
    ).toBeUndefined();
    expect(
      swagger.components.schemas.GeregistreerdeOrganisatie.properties
        .contactinfo,
    ).toBeDefined();
  });

  it('should generate a valid Swagger API document in YAML when outputFormat is application/yaml', async () => {
    const yamlService = <any>new SwaggerGenerationService(
      logger,
      <any>{
        language: 'nl',
        input: 'data/KVS-Input.json',
        output: 'output-yaml',
        primaryLanguage: 'nl',
        title: 'My Title',
        description: 'My Description',
        contextURL: 'http://example.com/context.jsonld',
        baseURL: 'http://example.com/',
        contactName: 'Contact name',
        contactURL: 'http://example.com/contact/',
        contactEmail: 'Contact e-mail',
        licenseName: 'License name',
        licenseURL: 'http://example.com/license/',
        versionAPI: '1.0.0.',
        versionSwagger: '3.0.4',
        outputFormat: [OutputFormat.Yaml],
        excludeClasses: [],
        excludeProperties: [],
        generateEmbedded: true,
        excludeClassesExpanded: [],
        excludePropertiesExpanded: [],
      },
      store,
    );

    await yamlService.store.addQuads(await parseJsonld(kvsInput));
    await yamlService.run();

    // Verify YAML files exist instead of JSON
    expect(existsSync('output-yaml/swagger/example.yaml')).toBe(true);
    expect(existsSync('output-yaml/swagger/components.yaml')).toBe(true);
    expect(existsSync('output-yaml/swagger/_embedded.yaml')).toBe(true);

    // Verify the YAML is valid and matches expected structure
    const yamlContent = readFileSync(
      'output-yaml/swagger/example.yaml',
    ).toString();
    const swagger = yaml.load(yamlContent) as any;

    expect(swagger.openapi).toBe('3.0.4');
    expect(swagger.info.title).toBe('My Title');
    expect(swagger.components.schemas.GeregistreerdPersoon).toBeDefined();

    // Cleanup
    rmSync('output-yaml', { recursive: true, force: true });
  });

  it('should generate both JSON and YAML output when both formats are specified', async () => {
    const multiService = <any>new SwaggerGenerationService(
      logger,
      <any>{
        language: 'nl',
        input: 'data/KVS-Input.json',
        output: 'output-both',
        primaryLanguage: 'nl',
        title: 'My Title',
        description: 'My Description',
        contextURL: 'http://example.com/context.jsonld',
        baseURL: 'http://example.com/',
        contactName: 'Contact name',
        contactURL: 'http://example.com/contact/',
        contactEmail: 'Contact e-mail',
        licenseName: 'License name',
        licenseURL: 'http://example.com/license/',
        versionAPI: '1.0.0.',
        versionSwagger: '3.0.4',
        outputFormat: [OutputFormat.Json, OutputFormat.Yaml],
        excludeClasses: [],
        excludeProperties: [],
        generateEmbedded: true,
        excludeClassesExpanded: [],
        excludePropertiesExpanded: [],
      },
      store,
    );

    await multiService.store.addQuads(await parseJsonld(kvsInput));
    await multiService.run();

    // Verify both JSON and YAML files exist
    expect(existsSync('output-both/swagger/example.json')).toBe(true);
    expect(existsSync('output-both/swagger/components.json')).toBe(true);
    expect(existsSync('output-both/swagger/_embedded.json')).toBe(true);
    expect(existsSync('output-both/swagger/example.yaml')).toBe(true);
    expect(existsSync('output-both/swagger/components.yaml')).toBe(true);
    expect(existsSync('output-both/swagger/_embedded.yaml')).toBe(true);

    // Verify JSON content
    const jsonContent = readFileSync(
      'output-both/swagger/example.json',
    ).toString();
    const jsonSwagger = JSON.parse(jsonContent);
    expect(jsonSwagger.openapi).toBe('3.0.4');
    expect(jsonSwagger.info.title).toBe('My Title');

    // Verify YAML content
    const yamlContent = readFileSync(
      'output-both/swagger/example.yaml',
    ).toString();
    const yamlSwagger = yaml.load(yamlContent) as any;
    expect(yamlSwagger.openapi).toBe('3.0.4');
    expect(yamlSwagger.info.title).toBe('My Title');

    // Cleanup
    rmSync('output-both', { recursive: true, force: true });
  });

  it('should not generate links when disableLinks is true', async () => {
    const noLinksService = <any>new SwaggerGenerationService(
      logger,
      <any>{
        language: 'nl',
        input: 'data/KVS-Input.json',
        output: 'output-nolinks',
        primaryLanguage: 'nl',
        title: 'My Title',
        description: 'My Description',
        contextURL: 'http://example.com/context.jsonld',
        baseURL: 'http://example.com/',
        contactName: 'Contact name',
        contactURL: 'http://example.com/contact/',
        contactEmail: 'Contact e-mail',
        licenseName: 'License name',
        licenseURL: 'http://example.com/license/',
        versionAPI: '1.0.0.',
        versionSwagger: '3.0.4',
        outputFormat: [OutputFormat.Json],
        excludeClasses: [],
        excludeProperties: [],
        disableLinks: true,
        generateEmbedded: true,
        excludeClassesExpanded: [],
        excludePropertiesExpanded: [],
      },
      store,
    );

    await noLinksService.store.addQuads(await parseJsonld(kvsInput));
    await noLinksService.run();

    const swagger = JSON.parse(
      readFileSync('output-nolinks/swagger/example.json').toString(),
    );
    const components = JSON.parse(
      readFileSync('output-nolinks/swagger/components.json').toString(),
    );
    const embedded = JSON.parse(
      readFileSync('output-nolinks/swagger/_embedded.json').toString(),
    );

    // The components.links key should be entirely absent
    expect(components.components.links).toBeUndefined();
    expect(embedded.components.links).toBeUndefined();

    // The per-class link files should not exist
    expect(existsSync('output-nolinks/swagger/components/links')).toBe(false);

    // No endpoint 200 response should contain a links key
    for (const path of Object.values<any>(swagger.paths)) {
      expect(path.get.responses['200'].links).toBeUndefined();
    }

    // Cleanup
    rmSync('output-nolinks', { recursive: true, force: true });
  });

  it('should still generate links when disableLinks is false', async () => {
    const withLinksService = <any>new SwaggerGenerationService(
      logger,
      <any>{
        language: 'nl',
        input: 'data/KVS-Input.json',
        output: 'output-withlinks',
        primaryLanguage: 'nl',
        title: 'My Title',
        description: 'My Description',
        contextURL: 'http://example.com/context.jsonld',
        baseURL: 'http://example.com/',
        contactName: 'Contact name',
        contactURL: 'http://example.com/contact/',
        contactEmail: 'Contact e-mail',
        licenseName: 'License name',
        licenseURL: 'http://example.com/license/',
        versionAPI: '1.0.0.',
        versionSwagger: '3.0.4',
        outputFormat: [OutputFormat.Json],
        excludeClasses: [],
        excludeProperties: [],
        disableLinks: false,
        excludeClassesExpanded: [],
        excludePropertiesExpanded: [],
      },
      store,
    );

    await withLinksService.store.addQuads(await parseJsonld(kvsInput));
    await withLinksService.run();

    const components = JSON.parse(
      readFileSync('output-withlinks/swagger/components.json').toString(),
    );

    // Some links should be present in the output
    expect(components.components.links).toBeDefined();
    expect(Object.keys(components.components.links).length).toBeGreaterThan(0);

    // Cleanup
    rmSync('output-withlinks', { recursive: true, force: true });
  });

  it('should not include abstract class in endpoints', async () => {
    await service.store.addQuads(await parseJsonld(kvsInput));
    await service.run();

    const swagger = JSON.parse(
      readFileSync('output/swagger/example.json').toString(),
    );

    // Abstract class
    expect(swagger.components.schemas.Agent).toBeUndefined();
    expect(Object.keys(swagger.paths).includes('Agent')).toBeFalsy();
  });

  it('should generate an _embedded file with all $ref resolved inline', async () => {
    await service.store.addQuads(await parseJsonld(kvsInput));
    await service.run();

    const embedded = JSON.parse(
      readFileSync('output/swagger/_embedded.json').toString(),
    );

    // The embedded file should have the same top-level structure
    expect(embedded.openapi).toBe('3.0.4');
    expect(embedded.components).toBeDefined();
    expect(embedded.components.schemas).toBeDefined();

    // Verify that a known referenced schema is now inlined
    // GeregistreerdPersoon.achternaam was a $ref target, now should be inlined
    const gp = embedded.components.schemas.GeregistreerdPersoon;
    expect(gp).toBeDefined();
    expect(gp.properties.achternaam).toBeDefined();
    // The property should be an inline schema, not a $ref
    expect(gp.properties.achternaam.$ref).toBeUndefined();
    expect(gp.properties.achternaam.title).toBe(
      'GeregistreerdPersoon.achternaam',
    );
  });

  it('should not generate an _embedded file when generateEmbedded is false', async () => {
    const noEmbeddedService = <any>new SwaggerGenerationService(
      logger,
      <any>{
        language: 'nl',
        input: 'data/KVS-Input.json',
        output: 'output-noembedded',
        primaryLanguage: 'nl',
        title: 'My Title',
        description: 'My Description',
        contextURL: 'http://example.com/context.jsonld',
        baseURL: 'http://example.com/',
        versionAPI: '1.0.0.',
        versionSwagger: '3.0.4',
        outputFormat: [OutputFormat.Json],
        excludeClasses: [],
        excludeProperties: [],
        generateEmbedded: false,
        excludeClassesExpanded: [],
        excludePropertiesExpanded: [],
      },
      store,
    );

    await noEmbeddedService.store.addQuads(await parseJsonld(kvsInput));
    await noEmbeddedService.run();

    // The embedded file should not exist
    expect(existsSync('output-noembedded/swagger/_embedded.json')).toBe(false);

    // The other files should still be generated
    expect(existsSync('output-noembedded/swagger/example.json')).toBe(true);
    expect(existsSync('output-noembedded/swagger/components.json')).toBe(true);

    // Cleanup
    rmSync('output-noembedded', { recursive: true, force: true });
  });

  it('should not generate an _embedded file when generateEmbedded is omitted (defaults to false)', async () => {
    const defaultService = <any>new SwaggerGenerationService(
      logger,
      <any>{
        language: 'nl',
        input: 'data/KVS-Input.json',
        output: 'output-default',
        primaryLanguage: 'nl',
        title: 'My Title',
        description: 'My Description',
        contextURL: 'http://example.com/context.jsonld',
        baseURL: 'http://example.com/',
        versionAPI: '1.0.0.',
        versionSwagger: '3.0.4',
        outputFormat: [OutputFormat.Json],
        excludeClasses: [],
        excludeProperties: [],
        excludeClassesExpanded: [],
        excludePropertiesExpanded: [],
      },
      store,
    );

    await defaultService.store.addQuads(await parseJsonld(kvsInput));
    await defaultService.run();

    // The embedded file should not exist when the flag is not provided
    expect(existsSync('output-default/swagger/_embedded.json')).toBe(false);

    // The other files should still be generated
    expect(existsSync('output-default/swagger/example.json')).toBe(true);
    expect(existsSync('output-default/swagger/components.json')).toBe(true);

    // Cleanup
    rmSync('output-default', { recursive: true, force: true });
  });

  it('should generate an _embedded file when generateEmbedded is true', async () => {
    const embeddedService = <any>new SwaggerGenerationService(
      logger,
      <any>{
        language: 'nl',
        input: 'data/KVS-Input.json',
        output: 'output-embedded',
        primaryLanguage: 'nl',
        title: 'My Title',
        description: 'My Description',
        contextURL: 'http://example.com/context.jsonld',
        baseURL: 'http://example.com/',
        versionAPI: '1.0.0.',
        versionSwagger: '3.0.4',
        outputFormat: [OutputFormat.Json],
        excludeClasses: [],
        excludeProperties: [],
        generateEmbedded: true,
        excludeClassesExpanded: [],
        excludePropertiesExpanded: [],
      },
      store,
    );

    await embeddedService.store.addQuads(await parseJsonld(kvsInput));
    await embeddedService.run();

    // The embedded file should exist
    expect(existsSync('output-embedded/swagger/_embedded.json')).toBe(true);

    // Cleanup
    rmSync('output-embedded', { recursive: true, force: true });
  });

  describe('enumerations', () => {
    const conceptUri = 'http://www.w3.org/2004/02/skos/core#Concept';
    const euronormId = 'urn:oslo-toolchain:test-euronorm';
    const brandstoftypeId = 'urn:oslo-toolchain:test-brandstoftype';

    // An enumeration as the converter writes it: in classes (with its labels) and in enumerations
    const enumerationClass = (id: string, label: string): any => ({
      '@id': id,
      '@type': 'Class',
      assignedURI: conceptUri,
      apLabel: [{ '@language': 'nl', '@value': label }],
    });

    // A SKOS Concept attribute as the converter adds it with --addConceptAttributes
    const conceptAttribute = (
      name: string,
      uri: string,
      definition: string,
      range: string,
    ): any => ({
      '@id': `urn:oslo-toolchain:test-euronorm-${name}`,
      '@type': 'http://www.w3.org/2002/07/owl#DatatypeProperty',
      assignedURI: uri,
      apLabel: [{ '@language': 'nl', '@value': name }],
      apDefinition: [{ '@language': 'nl', '@value': definition }],
      domain: { '@id': euronormId },
      range: { '@id': range },
      minCount: {
        '@value': '0',
        '@type': 'http://www.w3.org/2001/XMLSchema#integer',
      },
      maxCount: {
        '@value': '1',
        '@type': 'http://www.w3.org/2001/XMLSchema#integer',
      },
    });

    const input = {
      ...kvsInput,
      '@context': {
        ...kvsInput['@context'],
        enumerations: '@included',
        Enumeration: { '@id': 'skos:Concept' },
      },
      classes: [
        ...kvsInput.classes,
        enumerationClass(euronormId, 'Euronorm'),
        enumerationClass(brandstoftypeId, 'Brandstoftype'),
      ],
      enumerations: [
        { '@id': euronormId, '@type': 'Enumeration', assignedURI: conceptUri },
        {
          '@id': brandstoftypeId,
          '@type': 'Enumeration',
          assignedURI: conceptUri,
        },
      ],
      attributes: [
        ...kvsInput.attributes,
        conceptAttribute(
          'code',
          'http://www.w3.org/2004/02/skos/core#notation',
          'Code waarmee het concept binnen de codelijst wordt aangeduid.',
          'urn:oslo-toolchain:487667944', // xsd:string
        ),
        conceptAttribute(
          'voorkeursnaam',
          'http://www.w3.org/2004/02/skos/core#prefLabel',
          'Naam waarmee het concept bij voorkeur wordt aangeduid.',
          'urn:oslo-toolchain:1727880001', // rdf:langString
        ),
      ],
    };

    let schemas: any;

    beforeEach(async () => {
      const compactedService = <any>new SwaggerGenerationService(
        logger,
        <any>{
          language: 'nl',
          input: 'data/KVS-Input.json',
          output: 'output',
          title: 'My Title',
          description: 'My Description',
          contextURL: 'http://example.com/context.jsonld',
          baseURL: 'http://example.com/',
          versionAPI: '1.0.0.',
          versionSwagger: '3.0.4',
          outputFormat: [OutputFormat.Json],
          excludeClasses: [],
          excludeProperties: [],
          primaryLanguage: 'nl',
          expanded: false,
          excludeClassesExpanded: [],
          excludePropertiesExpanded: [],
        },
        store,
      );
      await compactedService.store.addQuads(await parseJsonld(input));
      await compactedService.run();

      schemas = JSON.parse(
        readFileSync('output/swagger/example.json').toString(),
      ).components.schemas;
    });

    it('should give an enumeration with attributes the same schema as a class', () => {
      expect(schemas.Euronorm).toEqual({
        title: 'Euronorm',
        type: 'object',
        description: 'Enumeratie van Euronorm',
        properties: {
          '@id': { type: 'string', format: 'uri' },
          '@type': {
            type: 'string',
            description: 'Object type (klasse Euronorm)',
            pattern: '^Euronorm$',
            default: 'Euronorm',
          },
          code: { $ref: '#/components/schemas/Euronorm.code' },
          voorkeursnaam: {
            $ref: '#/components/schemas/Euronorm.voorkeursnaam',
          },
        },
        required: ['@type'],
      });
      expect(schemas['Euronorm.code']).toEqual({
        title: 'Euronorm.code',
        description:
          'Code waarmee het concept binnen de codelijst wordt aangeduid.',
        type: 'string',
      });
      expect(schemas['Euronorm.voorkeursnaam']).toEqual({
        title: 'Euronorm.voorkeursnaam',
        description: 'Naam waarmee het concept bij voorkeur wordt aangeduid.',
        type: 'object',
        properties: {
          '@language': { type: 'string', pattern: '^nl$' },
          '@value': { type: 'string' },
        },
        required: ['@value', '@language'],
      });
    });

    it('should keep only @id for an enumeration without attributes', () => {
      expect(schemas.Brandstoftype).toEqual({
        title: 'Brandstoftype',
        type: 'object',
        description: 'Enumeratie van Brandstoftype',
        properties: { '@id': { type: 'string', format: 'uri' } },
        required: ['@id'],
      });
    });
  });

  it('should use the last redefinition of an attribute', async () => {
    const label = (value: string): any => [
      { '@language': 'nl', '@value': value },
    ];
    const classWithIdentifier = (
      name: string,
      parents: string[],
      minCount: string,
      maxCount: string,
    ): any[] => [
      {
        '@id': `urn:${name}`,
        '@type': 'Class',
        assignedURI: `http://example.org/${name}`,
        apLabel: label(name),
        parent: parents.map((parent) => ({ '@id': `urn:${parent}` })),
      },
      {
        '@id': `urn:${name}-identifier`,
        '@type': 'DatatypeProperty',
        assignedURI: 'http://purl.org/dc/terms/identifier',
        apLabel: label('identificator'),
        apDefinition: label(`Identificator van ${name}.`),
        domain: { '@id': `urn:${name}` },
        range: { '@id': 'urn:String' },
        minCount: { '@value': minCount },
        maxCount: { '@value': maxCount },
      },
    ];
    const redefinition = (child: string, parent: string): any => ({
      '@id': `urn:${child}-redefines-${parent}`,
      '@type': 'oslo:RedefinedAttribute',
      'oslo:childAttribute': { '@id': `urn:${child}-identifier` },
      'oslo:parentAttribute': { '@id': `urn:${parent}-identifier` },
    });

    store.addQuads(
      await parseJsonld({
        '@context': kvsInput['@context'],
        '@graph': [
          {
            '@id': 'urn:String',
            '@type': 'Datatype',
            assignedURI: 'http://www.w3.org/2001/XMLSchema#string',
            apLabel: label('String'),
          },
          ...classWithIdentifier('Agent', [], '0', '*'),
          ...classWithIdentifier('Persoon', ['Agent'], '1', '1'),
          ...classWithIdentifier('Zorgverlener', ['Agent', 'Persoon'], '0', '1'),
          redefinition('Persoon', 'Agent'),
          redefinition('Zorgverlener', 'Persoon'),
        ],
      }),
    );
    const schemas = service.createSchemas();

    expect(schemas.Agent.properties.identificator.type).toBe('array');
    expect(schemas.Agent.required).toEqual(['@type']);

    expect(schemas.Persoon.properties.identificator).toEqual({
      $ref: '#/components/schemas/Persoon.identificator',
    });
    expect(schemas['Persoon.identificator'].description).toBe(
      'Identificator van Persoon.',
    );
    expect(schemas.Persoon.required).toEqual(['@type', 'identificator']);

    expect(schemas.Zorgverlener.properties.identificator).toEqual({
      $ref: '#/components/schemas/Zorgverlener.identificator',
    });
    expect(schemas['Zorgverlener.identificator'].description).toBe(
      'Identificator van Zorgverlener.',
    );
    expect(schemas.Zorgverlener.required).toEqual(['@type']);
  });
});
