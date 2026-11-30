/**
 * @group unit
 */
import 'reflect-metadata';
import type { Logger } from '@oslo-flanders/core';
import { VoidLogger, QuadStore, ns } from '@oslo-flanders/core';
import type * as RDF from '@rdfjs/types';
import { DataFactory } from 'rdf-data-factory';
import { ShaclTemplateGenerationServiceConfiguration } from '../lib/config/ShaclTemplateGenerationServiceConfiguration';
import { ClassShapeBaseHandler } from '../lib/handlers/ClassShapeBaseHandler';
import { TranslationService } from '../lib/TranslationService';
import type { NamedOrBlankNode } from '../lib/types/IHandler';
import {
  baseData,
  baseDataWithoutAssignedURI,
  baseDataWithSkosConceptAndProperties,
  baseDataWithSubClass,
} from './data/classShapeBaseHandlerMockData';
import { parseJsonld } from './test-utils';

describe('ClassShapeBaseHandler', () => {
  const logger: Logger = new VoidLogger();
  const df: DataFactory = new DataFactory();
  const translationService: TranslationService = new TranslationService(logger);

  let store: QuadStore;
  let shaclStore: QuadStore;
  let handler: ClassShapeBaseHandler;
  let config: ShaclTemplateGenerationServiceConfiguration;
  let params: any;

  const classIdToShapeIdMap: Map<string, NamedOrBlankNode> = new Map([
    [
      'http://example.org/.well-known/id/class/1',
      df.namedNode('http://example.org/id/shape/1'),
    ],
  ]);

  beforeEach(async () => {
    store = new QuadStore();
    shaclStore = new QuadStore();
    config = new ShaclTemplateGenerationServiceConfiguration();

    params = {
      mode: 'grouped',
      language: 'nl',
      applicationProfileURL: '',
      constraint: [],
      addRuleNumbers: false,
    };

    await config.createFromCli(params);

    handler = new ClassShapeBaseHandler(config, logger, translationService);
    (<any>handler).classIdToShapeIdMap = classIdToShapeIdMap;
  });

  it('should add base constraints for a class to a quad store', async () => {
    store.addQuads(await parseJsonld(baseData));
    handler.handle(
      df.namedNode('http://example.org/.well-known/id/class/1'),
      store,
      shaclStore,
    );

    const shaclQuads: RDF.Quad[] = shaclStore.findQuads(null, null, null, null);

    expect(shaclQuads.length).toBe(5);
    expect(
      shaclQuads.some(
        (quad: RDF.Quad) =>
          quad.object.equals(ns.shacl('NodeShape')) &&
          quad.subject.equals(df.namedNode('http://example.org/id/shape/1')),
      ),
    ).toBe(true);

    expect(
      shaclQuads.some(
        (quad: RDF.Quad) =>
          quad.predicate.equals(ns.shacl('targetClass')) &&
          quad.object.equals(df.namedNode('http://example.org/id/class/1')),
      ),
    ).toBe(true);

    expect(
      shaclQuads.some(
        (quad: RDF.Quad) =>
          quad.predicate.equals(ns.shacl('closed')) &&
          quad.object.equals(df.literal('false', ns.xsd('boolean'))),
      ),
    ).toBe(true);

    expect(
      shaclQuads.some(
        (quad: RDF.Quad) =>
          quad.predicate.equals(ns.rdfs('label')) &&
          quad.object.equals(df.literal('myLabel', 'nl')),
      ),
    ).toBe(true);

    expect(
      shaclQuads.some(
        (quad: RDF.Quad) =>
          quad.predicate.equals(ns.rdfs('comment')) &&
          quad.object.equals(df.literal('myDescription', 'nl')),
      ),
    ).toBe(true);
  });

  it('should add a link to the application profile if option is configured', async () => {
    store.addQuads(await parseJsonld(baseData));
    params.applicationProfileURL = 'http://example.org/ap';
    await config.createFromCli(params);

    handler.handle(
      df.namedNode('http://example.org/.well-known/id/class/1'),
      store,
      shaclStore,
    );

    const shaclQuads: RDF.Quad[] = shaclStore.findQuads(null, null, null, null);

    expect(shaclQuads.length).toBe(6);
    expect(
      shaclQuads.some(
        (quad: RDF.Quad) =>
          quad.predicate.equals(
            df.namedNode('http://www.w3.org/2000/01/rdf-schema#seeAlso'),
          ) &&
          quad.subject.equals(
            df.namedNode('http://example.org/id/shape/1'),
          ) &&
          quad.object.equals(
            df.namedNode('http://example.org/ap#MyLabel'),
          ),
      ),
    ).toBe(true);
  });

  it('should throw an error when the assigned URI is missing', async () => {
    store.addQuads(await parseJsonld(baseDataWithoutAssignedURI));
    expect(() =>
      handler.handle(
        df.namedNode('http://example.org/.well-known/id/class/1'),
        store,
        shaclStore,
      ),
    ).toThrow(
      new Error(
        `Unable to find the assigned URI for subject "http://example.org/.well-known/id/class/1".`,
      ),
    );
  });

  it('should skip NodeShape generation for a filtered URI without properties', async () => {
    store.addQuads(await parseJsonld({
      '@id': 'http://example.org/.well-known/id/class/1',
      '@type': 'http://www.w3.org/2000/01/rdf-schema#Class',
      'https://implementatie.data.vlaanderen.be/ns/oslo-toolchain#assignedURI': {
        '@id': 'http://www.w3.org/2004/02/skos/core#Concept',
      },
      'https://implementatie.data.vlaanderen.be/ns/oslo-toolchain#vocLabel': {
        '@value': 'myLabel',
        '@language': 'nl',
      },
    }));
    handler.handle(
      df.namedNode('http://example.org/.well-known/id/class/1'),
      store,
      shaclStore,
    );

    const shaclQuads: RDF.Quad[] = shaclStore.findQuads(null, null, null, null);
    expect(shaclQuads.length).toBe(0);
  });

  it('should generate NodeShape for a filtered URI when the class has properties', async () => {
    store.addQuads(await parseJsonld(baseDataWithSkosConceptAndProperties));
    handler.handle(
      df.namedNode('http://example.org/.well-known/id/class/1'),
      store,
      shaclStore,
    );

    const shaclQuads: RDF.Quad[] = shaclStore.findQuads(null, null, null, null);

    expect(shaclQuads.length).toBe(5);
    expect(
      shaclQuads.some(
        (quad: RDF.Quad) =>
          quad.object.equals(ns.shacl('NodeShape')) &&
          quad.subject.equals(df.namedNode('http://example.org/id/shape/1')),
      ),
    ).toBe(true);

    expect(
      shaclQuads.some(
        (quad: RDF.Quad) =>
          quad.predicate.equals(ns.shacl('targetClass')) &&
          quad.object.equals(df.namedNode('http://www.w3.org/2004/02/skos/core#Concept')),
      ),
    ).toBe(true);
  });

  it('should add target class to super class', async () => {
    store.addQuads(await parseJsonld(baseDataWithSubClass));
    handler.handle(
      df.namedNode('http://example.org/.well-known/id/class/1'),
      store,
      shaclStore,
    );

    const shaclQuads: RDF.Quad[] = shaclStore.findQuads(null, null, null, null);

    expect(
      shaclQuads.some(
        (quad: RDF.Quad) =>
          quad.predicate.equals(ns.shacl('targetClass')) &&
          quad.object.equals(df.namedNode('http://example.org/id/class/1')),
      ),
    ).toBe(true);

    expect(
      shaclQuads.some(
        (quad: RDF.Quad) =>
          quad.predicate.equals(ns.shacl('targetClass')) &&
          quad.object.equals(df.namedNode('http://example.org/id/class/2')),
      ),
    ).toBe(true);
  });
});
