import type { Logger } from '@oslo-flanders/core';
import type * as RDF from '@rdfjs/types';
import { DataFactory } from 'rdf-data-factory';
import type { QuadStore } from '../store/QuadStore';
import { ns } from './namespaces';

export function getApplicationProfileLabel(
  subject: RDF.Term,
  store: QuadStore,
  language: string | null = null,
): RDF.Literal | undefined {
  const labels = store.getLabels(subject);

  if (labels.some((x) => x.predicate.equals(ns.oslo('apLabel')))) {
    return <RDF.Literal>(
      labels.find(
        (x) =>
          x.predicate.equals(ns.oslo('apLabel')) &&
          (<RDF.Literal>x.object).language === (language || ''),
      )?.object
    );
  }

  if (labels.some((x) => x.predicate.equals(ns.oslo('vocLabel')))) {
    return <RDF.Literal>(
      labels.find(
        (x) =>
          x.predicate.equals(ns.oslo('vocLabel')) &&
          (<RDF.Literal>x.object).language === (language || ''),
      )?.object
    );
  }
  return <RDF.Literal | undefined>(
    labels.find((x) => x.predicate.equals(ns.oslo('diagramLabel')))?.object
  );
}

export function getVocabularyLabel(
  subject: RDF.Term,
  store: QuadStore,
  language: string | null = null,
): RDF.Literal | undefined {
  const labels = store.getLabels(subject);

  if (labels.some((x) => x.predicate.equals(ns.oslo('vocLabel')))) {
    return <RDF.Literal>(
      labels.find(
        (x) =>
          x.predicate.equals(ns.oslo('vocLabel')) &&
          (<RDF.Literal>x.object).language === (language || ''),
      )?.object
    );
  }
  return <RDF.Literal | undefined>(
    labels.find((x) => x.predicate.equals(ns.oslo('diagramLabel')))?.object
  );
}

export function getApplicationProfileDefinition(
  subject: RDF.Term,
  store: QuadStore,
  language: string | null = null,
): RDF.Literal | undefined {
  const definitions = store.getDefinitions(subject);

  if (definitions.some((x) => x.predicate.equals(ns.oslo('apDefinition')))) {
    return <RDF.Literal>(
      definitions.find(
        (x) =>
          x.predicate.equals(ns.oslo('apDefinition')) &&
          (<RDF.Literal>x.object).language === (language || ''),
      )?.object
    );
  }

  if (definitions.some((x) => x.predicate.equals(ns.oslo('vocDefinition')))) {
    return <RDF.Literal>(
      definitions.find(
        (x) =>
          x.predicate.equals(ns.oslo('vocDefinition')) &&
          (<RDF.Literal>x.object).language === (language || ''),
      )?.object
    );
  }

  return undefined;
}

export function getVocabularyDefinition(
  subject: RDF.Term,
  store: QuadStore,
  language: string | null = null,
): RDF.Literal | undefined {
  const definitions = store.getDefinitions(subject);

  if (definitions.some((x) => x.predicate.equals(ns.oslo('vocDefinition')))) {
    return <RDF.Literal>(
      definitions.find(
        (x) =>
          x.predicate.equals(ns.oslo('vocDefinition')) &&
          (<RDF.Literal>x.object).language === (language || ''),
      )?.object
    );
  }

  return undefined;
}

export function getApplicationProfileUsageNote(
  subject: RDF.Term,
  store: QuadStore,
  language: string | null = null,
): RDF.Literal | undefined {
  const usageNotes = store.getUsageNotes(subject);

  if (usageNotes.some((x) => x.predicate.equals(ns.oslo('apUsageNote')))) {
    return <RDF.Literal>(
      usageNotes.find(
        (x) =>
          x.predicate.equals(ns.oslo('apUsageNote')) &&
          (<RDF.Literal>x.object).language === (language || ''),
      )?.object
    );
  }

  if (usageNotes.some((x) => x.predicate.equals(ns.oslo('vocUsageNote')))) {
    return <RDF.Literal>(
      usageNotes.find(
        (x) =>
          x.predicate.equals(ns.oslo('vocUsageNote')) &&
          (<RDF.Literal>x.object).language === (language || ''),
      )?.object
    );
  }

  return undefined;
}

export function getVocabularyUsageNote(
  subject: RDF.Term,
  store: QuadStore,
  language: string | null = null,
): RDF.Literal | undefined {
  const usageNotes = store.getUsageNotes(subject);

  if (usageNotes.some((x) => x.predicate.equals(ns.oslo('vocUsageNote')))) {
    return <RDF.Literal>(
      usageNotes.find(
        (x) =>
          x.predicate.equals(ns.oslo('vocUsageNote')) &&
          (<RDF.Literal>x.object).language === (language || ''),
      )?.object
    );
  }

  return undefined;
}

export function getMinCount(
  subject: RDF.Term,
  store: QuadStore,
): string | undefined {
  return store.findObject(subject, ns.shacl('minCount'))?.value;
}

export function getMaxCount(
  subject: RDF.Term,
  store: QuadStore,
): string | undefined {
  return store.findObject(subject, ns.shacl('maxCount'))?.value;
}

export function createList(
  items: RDF.Term[],
  store: QuadStore,
  df: DataFactory,
): RDF.BlankNode | RDF.NamedNode {
  const list: RDF.BlankNode[] | RDF.NamedNode[] = [df.blankNode()];
  const quads: RDF.Quad[] = [];

  /* Empty list has a single NamedNode RDF:nil */
  if (items.length === 0) return df.namedNode(ns.rdf('nil'));

  items.forEach((entry: RDF.Term, index: number) => {
    const subject: RDF.Term = list[index];
    const object: RDF.Term = entry;

    /* Items must be identifiers */
    if (object.termType !== 'NamedNode' && object.termType !== 'BlankNode')
      return;

    /* Current list item */
    quads.push(df.quad(subject, ns.rdf('first'), object));

    if (index === items.length - 1) {
      /* End of list */
      quads.push(df.quad(subject, ns.rdf('rest'), ns.rdf('nil')));
    } else {
      /* Next item of the list */
      list.push(df.blankNode());
      const nextSubject: RDF.Term = list[index + 1];

      /* Items must be identifiers */
      if (nextSubject.termType !== 'BlankNode') return;

      quads.push(df.quad(subject, ns.rdf('rest'), nextSubject));
    }
  });

  store.addQuads(quads);

  return list[0];
}

// Checks whether node inherits from ancestor regardless of number of generations
function isSubclassOf(
  node: RDF.Term,
  ancestor: RDF.Term,
  store: QuadStore,
  seen: Set<string> = new Set(),
): boolean {
  for (const parent of store.findObjects(node, ns.rdfs('subClassOf'))) {
    if (parent.value === ancestor.value) return true;
    if (seen.has(parent.value)) continue;
    seen.add(parent.value);
    if (isSubclassOf(parent, ancestor, store, seen)) return true;
  }
  return false;
}

export function findAllAttributes(
  subject: RDF.Term,
  attributeIds: RDF.Term[],
  store: QuadStore,
  logger: Logger,
  visited: Set<string> = new Set(),
): RDF.Term[] {
  let parentIds: RDF.Term[] = store.findObjects(subject, ns.rdfs('subClassOf'));

  if (visited.has(subject.value)) {
    logger.warn(
      `[QuadStore]: Circular reference detected for ${subject.value}`,
    );
    return attributeIds;
  }
  visited.add(subject.value);

  // Merge all referenced dummy parents with the real one based on assigned URI
  let additionalParentIds: RDF.Term[] = [];
  for (const parentId of parentIds) {
    const assignedUri = store.findObject(parentId, ns.oslo('assignedURI'));
    if (!assignedUri) continue;
    // Can't be a dummy if it has attributes
    if (store.findSubjects(ns.rdfs('domain'), parentId).length > 0) continue;

    additionalParentIds = [
      ...additionalParentIds,
      ...store.findSubjects(ns.oslo('assignedURI'), assignedUri).filter(
        (item) =>
          item.value !== parentId.value && // not the potential dummy itself
          !visited.has(item.value) && // not on the current path
          !isSubclassOf(item, parentId, store), // not a descendant of the potential dummy
      ),
    ];
  }
  parentIds = [...parentIds, ...additionalParentIds];

  // Collect all attributes
  attributeIds = [
    ...attributeIds,
    ...store.findSubjects(ns.rdfs('domain'), subject),
  ];

  // Recursive search further for attributes
  for (const parentId of parentIds)
    attributeIds = findAllAttributes(
      parentId,
      attributeIds,
      store,
      logger,
      visited,
    );

  // Remove from visited so other paths can still traverse through this node
  visited.delete(subject.value);

  return attributeIds;
}

export function areStoresEqual(store1: QuadStore, store2: QuadStore): boolean {
  const quads1 = store1.findQuads(null, null, null, null);
  const quads2 = store2.findQuads(null, null, null, null);
  // Quick check: different sizes means not equal
  // Second check allows store2 to have more quads than store1 if it has all quads of store1 plus more
  if (quads1.length !== quads2.length) {
    console.log(
      `[QuadStore]: Store1 has a length of ${quads1.length} whilst Store2 has a length of ${quads2.length}.`,
    );
    return false;
  }

  // Check if every quad in store1 exists in store2
  // If there is a variation in quads, we know something is up
  for (const quad1 of quads1) {
    const matchingQuad = store2.findQuad(
      quad1.subject,
      quad1.predicate,
      quad1.object,
      quad1.graph,
    );

    if (!matchingQuad) {
      console.log(
        `[QuadStore]: Quad not found in store2: ${quad1.subject?.value} ${quad1.predicate?.value} ${quad1.object?.value} ${quad1.graph?.value}`,
      );
      return false;
    }
  }

  return true;
}

export function isEnumeration(store: QuadStore, element: RDF.Term): boolean {
  // Check if the element is in the enumerations list
  const enumerations = store.getEnumerations();
  return enumerations.some((enumeration) => enumeration.equals(element));
}

function hasAttributesOrParents(subject: RDF.Term, store: QuadStore): boolean {
  return (
    store.findSubjects(ns.rdfs('domain'), subject).length > 0 ||
    store.findObjects(subject, ns.rdfs('subClassOf')).length > 0
  );
}

// The converter only gives a type to classes that are on the diagram
function isOnDiagram(subject: RDF.Term, store: QuadStore): boolean {
  return store.findObjects(subject, ns.rdf('type')).length > 0;
}

// Finds the class a dummy stands in for, based on the assigned URI.
// Returns undefined if the given class is not a dummy, or if there is more than one candidate
function findRealClass(
  dummy: RDF.Term,
  store: QuadStore,
): RDF.Term | undefined {
  const assignedUri = store.findObject(dummy, ns.oslo('assignedURI'));
  if (!assignedUri || hasAttributesOrParents(dummy, store)) return undefined;
  // All enumerations have this URI, so it doesn't tell which one is meant
  if (assignedUri.equals(ns.skos('Concept'))) return undefined;

  const sameUri = store.findSubjects(ns.oslo('assignedURI'), assignedUri);
  const realClasses = sameUri.filter(
    (item) =>
      item.value !== dummy.value &&
      !isEnumeration(store, item) &&
      // has to say more about the class than the dummy does
      (hasAttributesOrParents(item, store) ||
        (isOnDiagram(item, store) && !isOnDiagram(dummy, store))) &&
      // not a specialisation that reuses the URI of its parent, this also avoids circular inheritance
      !sameUri.some((other) => isSubclassOf(item, other, store)),
  );
  return realClasses.length === 1 ? realClasses[0] : undefined;
}

/**
 * Replaces dummy parents by the class they stand in for, so that inheritance can be followed
 * through rdfs:subClassOf only. A dummy is a copy of a class with the same assigned URI,
 * but without attributes and parents
 */
export function resolveDummyParents(store: QuadStore): void {
  const df = new DataFactory();

  for (const { object: parent } of store.findQuads(
    null,
    ns.rdfs('subClassOf'),
    null,
  )) {
    const realClass = findRealClass(parent, store);
    if (!realClass) continue;

    // Ranges have to move along with the children, otherwise they lose their subclasses
    for (const predicate of [ns.rdfs('subClassOf'), ns.rdfs('range')]) {
      for (const quad of store.findQuads(null, predicate, parent)) {
        store.removeQuad(quad);
        store.addQuad(
          df.quad(
            quad.subject,
            quad.predicate,
            <RDF.Quad_Object>realClass,
            quad.graph,
          ),
        );
      }
    }
  }
}
