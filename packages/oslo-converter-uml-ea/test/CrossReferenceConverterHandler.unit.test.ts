/**
 * @group unit
 */
import 'reflect-metadata';
import { QuadStore, ns } from '@oslo-flanders/core';
import type { DataRegistry } from '@oslo-flanders/ea-uml-extractor';
import {
  CrossReferenceType,
  ElementType,
} from '@oslo-flanders/ea-uml-extractor';
import { AttributeConverterHandler } from '../lib/converter-handlers/AttributeConverterHandler';
import { CrossReferenceConverterHandler } from '../lib/converter-handlers/CrossReferenceConverterHandler';
import { TagNames } from '../lib/enums/TagNames';
import {
  createAttribute,
  createCrossReference,
  createElement,
  createHandler,
  createModel,
  createUriRegistry,
} from './test-utils';

describe.each([
  ['redefined', CrossReferenceType.Redefined, ns.oslo('RedefinedAttribute')],
  ['subsetted', CrossReferenceType.Subsetted, ns.oslo('SubsettedAttribute')],
])('CrossReferenceConverterHandler for %s attributes', (_, type, rdfType) => {
  // Geldbedrag.valuta (child) redefines or subsets Dimensie.eenheid (parent)
  const dimensie = createElement(1, 'Dimensie');
  const geldbedrag = createElement(2, 'Geldbedrag');
  const eenheid = createAttribute(10, 'eenheid', dimensie);
  const valuta = createAttribute(20, 'valuta', geldbedrag);

  // Runs the steps in the same order as EaUmlConversionService and returns the exported
  // cross references as [child, parent]
  async function convert(
    model: DataRegistry,
  ): Promise<(string | undefined)[][]> {
    const attributeHandler = createHandler(AttributeConverterHandler);
    const crossReferenceHandler = createHandler(CrossReferenceConverterHandler);
    const uriRegistry = createUriRegistry();
    const store = new QuadStore();

    await attributeHandler.filterIgnoredObjects(model);
    await crossReferenceHandler.filterIgnoredObjects(model);
    await attributeHandler.assignUris(model, uriRegistry);
    await attributeHandler.convert(model, uriRegistry, store);
    await crossReferenceHandler.convert(model, uriRegistry, store);

    return store
      .findSubjects(ns.rdf('type'), rdfType)
      .map((subject) => [
        store.findObject(subject, ns.oslo('childAttribute'))?.value,
        store.findObject(subject, ns.oslo('parentAttribute'))?.value,
      ]);
  }

  it('should export the reference when both attributes are on the diagram', async () => {
    const model = createModel({
      elements: [dimensie, geldbedrag],
      attributes: [eenheid, valuta],
      crossReferences: [createCrossReference(valuta, eenheid, type)],
    });

    expect(await convert(model)).toEqual([
      [
        `urn:oslo-toolchain:${valuta.osloGuid}`,
        `urn:oslo-toolchain:${eenheid.osloGuid}`,
      ],
    ]);
  });

  it.each([
    ['neither attribute is', []],
    ['only the child is', [geldbedrag]],
    ['only the parent is', [dimensie]],
  ])(
    'should not export the reference when %s on the diagram',
    async (_case, onDiagram) => {
      const model = createModel({
        elements: [dimensie, geldbedrag],
        attributes: [eenheid, valuta],
        crossReferences: [createCrossReference(valuta, eenheid, type)],
        onDiagram,
      });

      expect(await convert(model)).toEqual([]);
    },
  );

  it('should not export the reference when the parent is ignored', async () => {
    const ignoredEenheid = createAttribute(10, 'eenheid', dimensie, [
      { tagName: TagNames.Ignore, tagValue: 'true' },
    ]);
    const model = createModel({
      elements: [dimensie, geldbedrag],
      attributes: [ignoredEenheid, valuta],
      crossReferences: [createCrossReference(valuta, ignoredEenheid, type)],
    });

    expect(await convert(model)).toEqual([]);
  });

  it('should not export the reference between values of enumerations', async () => {
    const parentEnumeration = createElement(
      1,
      'Eenheid',
      ElementType.Enumeration,
    );
    const childEnumeration = createElement(
      2,
      'Valuta',
      ElementType.Enumeration,
    );
    const parentValue = createAttribute(10, 'geld', parentEnumeration);
    const childValue = createAttribute(20, 'euro', childEnumeration);
    const model = createModel({
      elements: [parentEnumeration, childEnumeration],
      attributes: [parentValue, childValue],
      crossReferences: [createCrossReference(childValue, parentValue, type)],
    });

    expect(await convert(model)).toEqual([]);
  });
});
