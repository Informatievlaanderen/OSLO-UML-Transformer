import { VoidLogger } from '@oslo-flanders/core/lib/logging/VoidLogger';
import type {
  CrossReferenceType,
  DataRegistry,
  EaTag,
} from '@oslo-flanders/ea-uml-extractor';
import {
  EaAttribute,
  EaCrossReference,
  EaElement,
  ElementType,
} from '@oslo-flanders/ea-uml-extractor';
import { EaUmlConverterConfiguration } from '../lib/config/EaUmlConverterConfiguration';
import { UriRegistry } from '../lib/UriRegistry';

// All test objects are in the same package
const PACKAGE_ID = 1;
const PACKAGE_NAME = 'TestPackage';

/**
 * Creates a converter handler with a configuration and a logger, which are normally injected
 */
export function createHandler<T>(Handler: new () => T): T {
  const config = new EaUmlConverterConfiguration();
  (<any>config)._publicationEnvironment = 'https://example.org/';

  const handler = new Handler();
  (<any>handler).config = config;
  (<any>handler).logger = new VoidLogger();
  return handler;
}

export function createElement(
  id: number,
  name: string,
  type: ElementType = ElementType.Class,
): EaElement {
  const element = new EaElement(
    id,
    name,
    `{guid-element-${id}}`,
    type,
    PACKAGE_ID,
    0,
    false,
  );
  element.path = `${PACKAGE_NAME}:${name}`;
  element.tags = [];
  return element;
}

/**
 * Creates an attribute of the given element, with String as range and cardinality 1..1
 */
export function createAttribute(
  id: number,
  name: string,
  element: EaElement,
  tags: EaTag[] = [],
): EaAttribute {
  const attribute = new EaAttribute(
    id,
    name,
    `{guid-attribute-${id}}`,
    element.id,
    'String',
    '1',
    '1',
    '',
  );
  attribute.path = `${element.path}:${name}`;
  attribute.tags = tags;
  return attribute;
}

/**
 * Creates the reference for a child attribute that redefines or subsets a parent attribute
 */
export function createCrossReference(
  child: EaAttribute,
  parent: EaAttribute,
  type: CrossReferenceType,
): EaCrossReference {
  return new EaCrossReference(
    1,
    'CustomProperties',
    `{guid-crossreference-${child.id}-${parent.id}}`,
    PACKAGE_ID,
    child.id,
    child.name,
    child.eaGuid,
    parent.id,
    parent.name,
    parent.eaGuid,
    type,
  );
}

/**
 * Creates a model with the given content. All elements are on the target diagram,
 * unless onDiagram contains the ones that are
 */
export function createModel({
  elements,
  attributes = [],
  crossReferences = [],
  onDiagram = elements,
}: {
  elements: EaElement[];
  attributes?: EaAttribute[];
  crossReferences?: EaCrossReference[];
  onDiagram?: EaElement[];
}): DataRegistry {
  return <DataRegistry>(<unknown>{
    elements,
    attributes,
    crossReferences,
    targetDiagram: {
      name: 'TestDiagram',
      packageId: PACKAGE_ID,
      elementIds: onDiagram.map((x) => x.id),
    },
  });
}

/**
 * Creates a URI registry that only contains the base URI of the test package
 */
export function createUriRegistry(): UriRegistry {
  const uriRegistry = new UriRegistry();
  uriRegistry.packageIdUriMap = new Map([
    [PACKAGE_ID, new URL('https://example.org/ns/')],
  ]);
  return uriRegistry;
}
