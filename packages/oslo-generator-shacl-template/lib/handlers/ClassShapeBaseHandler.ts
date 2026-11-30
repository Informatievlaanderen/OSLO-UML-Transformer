import {
  getApplicationProfileLabel,
  getApplicationProfileDefinition,
  getApplicationProfileUsageNote,
  type Logger,
  type QuadStore,
  isStandardDatatype,
  toPascalCase,
} from '@oslo-flanders/core';
import { ns } from '@oslo-flanders/core';
import type * as RDF from '@rdfjs/types';
import { ShaclHandler } from '../types/IHandler';
import { inject } from 'inversify';
import { TranslationService } from '../TranslationService';
import { ShaclTemplateGenerationServiceConfiguration } from '../config/ShaclTemplateGenerationServiceConfiguration';
import { ShaclTemplateGenerationServiceIdentifier } from '../config/ShaclTemplateGenerationServiceIdentifier';
import { shouldFilterUri } from '../constants/filteredUris';

export class ClassShapeBaseHandler extends ShaclHandler {
  public constructor(
    @inject(ShaclTemplateGenerationServiceIdentifier.Configuration)
    config: ShaclTemplateGenerationServiceConfiguration,
    @inject(ShaclTemplateGenerationServiceIdentifier.Logger) logger: Logger,
    @inject(ShaclTemplateGenerationServiceIdentifier.TranslationService)
    translationService: TranslationService,
  ) {
    super(config, logger, translationService);
  }

  public handle(
    subject: RDF.NamedNode,
    store: QuadStore,
    shaclStore: QuadStore,
  ): void {
    const assignedURI = store.getAssignedUri(subject);

    if (!assignedURI) {
      throw new Error(
        `Unable to find the assigned URI for subject "${subject.value}".`,
      );
    }

    // Skip generating a NodeShape for filtered URIs
    // https://github.com/Informatievlaanderen/OSLO-UML-Transformer/issues/191
    // However, if the class itself has attributes,
    // we should still generate a NodeShape so those property shapes have a valid target.
    if (shouldFilterUri(assignedURI)) {
      const hasProperties =
        store.findSubjects(ns.rdfs('domain'), subject).length > 0;
      if (!hasProperties) {
        this.logger.info(
          `[ClassShapeBaseHandler]: "No shape generated for ${subject.value}" with filtered assigned URI "${assignedURI.value}".`,
        )
        return;
      }
    }

    const label: RDF.Literal | undefined = getApplicationProfileLabel(
      subject,
      store,
      this.config.language,
    );

    if (!label) {
      throw new Error(
        `Unable to find the label for subject "${subject.value}".`,
      );
    }

    const description: RDF.Literal | undefined =
      getApplicationProfileDefinition(subject, store, this.config.language);

    // https://vlaamseoverheid.atlassian.net/browse/DATAST-1279
    // Don't include primitive datatypes
    const isPrimitiveDatatype: boolean = isStandardDatatype(assignedURI.value);
    if (!description && !isPrimitiveDatatype) {
      this.logger.warn(
        `Unable to find the description for subject "${subject.value}".`,
      );
    }

    const usageNote: RDF.Literal | undefined = getApplicationProfileUsageNote(
      subject,
      store,
      this.config.language,
    );

    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const shapeId = this.classIdToShapeIdMap.get(subject.value)!;

    shaclStore.addQuads([
      this.df.quad(
        <RDF.NamedNode>shapeId,
        ns.rdf('type'),
        ns.shacl('NodeShape'),
      ),
      this.df.quad(
        <RDF.NamedNode>shapeId,
        ns.shacl('closed'),
        this.df.literal('false', ns.xsd('boolean')),
      ),
      this.df.quad(<RDF.NamedNode>shapeId, ns.rdfs('label'), label),
      ...(description
        ? [this.df.quad(shapeId, ns.rdfs('comment'), description)]
        : []),
      ...(usageNote
        ? [this.df.quad(shapeId, ns.vann('usageNote'), usageNote)]
        : []),
    ]);

    // Add rdfs:seeAlso link to the HTML documentation for this class shape
    if (this.config.applicationProfileURL) {
      const seeAlso = `${this.config.applicationProfileURL}#${toPascalCase(label.value)}`;
      shaclStore.addQuad(
        this.df.quad(
          <RDF.NamedNode>shapeId,
          ns.rdfs('seeAlso'),
          this.df.namedNode(seeAlso),
        ),
      );
    }

    const targetClasses: RDF.NamedNode[] = [assignedURI];

    /*
     * Regular inheritance: recursive walk from child to all its parents
     * by following the inverse path of the rdfs:subClassOf relation.
     */
    this.discoverTargetClasses(subject, store, targetClasses);

    for (const targetClass of targetClasses) {
      shaclStore.addQuads([
        this.df.quad(
          <RDF.NamedNode>shapeId,
          ns.shacl('targetClass'),
          targetClass,
        ),
      ]);
    }

    super.handle(subject, store, shaclStore);
  }

  private discoverTargetClasses(
    classId: RDF.NamedNode,
    store: QuadStore,
    targetClasses: RDF.NamedNode[],
  ) {
    for (const subClassId of store.findSubjects(
      ns.rdfs('subClassOf'),
      classId,
    )) {
      // Skip excluded classes
      const subClassLabel = getApplicationProfileLabel(
        subClassId as RDF.NamedNode,
        store,
        this.config.language,
      );
      if (subClassLabel && this.config.excludeClasses.includes(toPascalCase(subClassLabel.value))) {
        continue;
      }

      const subClassAssignedURI = store.findObject(
        subClassId,
        ns.oslo('assignedURI'),
      );
      targetClasses.push(subClassAssignedURI as RDF.NamedNode);
      this.discoverTargetClasses(
        subClassId as RDF.NamedNode,
        store,
        targetClasses,
      );
    }
  }
}
