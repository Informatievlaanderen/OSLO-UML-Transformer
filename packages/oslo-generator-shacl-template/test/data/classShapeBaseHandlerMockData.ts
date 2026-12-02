export const baseData = {
  '@id': 'http://example.org/.well-known/id/class/1',
  '@type': 'http://www.w3.org/2000/01/rdf-schema#Class',
  'https://implementatie.data.vlaanderen.be/ns/oslo-toolchain#assignedURI': {
    '@id': 'http://example.org/id/class/1',
  },
  'https://implementatie.data.vlaanderen.be/ns/oslo-toolchain#vocLabel': {
    '@value': 'myLabel',
    '@language': 'nl',
  },
  'https://implementatie.data.vlaanderen.be/ns/oslo-toolchain#apDefinition': {
    '@value': 'myDescription',
    '@language': 'nl',
  },
};

export const baseDataWithoutAssignedURI = {
  '@id': 'http://example.org/.well-known/id/class/1',
  '@type': 'http://www.w3.org/2000/01/rdf-schema#Class',
};

export const baseDataWithSkosConceptAndProperties = [
  {
    '@id': 'http://example.org/.well-known/id/class/1',
    '@type': 'http://www.w3.org/2000/01/rdf-schema#Class',
    'https://implementatie.data.vlaanderen.be/ns/oslo-toolchain#assignedURI': {
      '@id': 'http://www.w3.org/2004/02/skos/core#Concept',
    },
    'https://implementatie.data.vlaanderen.be/ns/oslo-toolchain#vocLabel': {
      '@value': 'myLabel',
      '@language': 'nl',
    },
    'https://implementatie.data.vlaanderen.be/ns/oslo-toolchain#apDefinition': {
      '@value': 'myDescription',
      '@language': 'nl',
    },
  },
  {
    '@id': 'http://example.org/.well-known/id/property/1',
    '@type': 'http://www.w3.org/2002/07/owl#DatatypeProperty',
    'https://implementatie.data.vlaanderen.be/ns/oslo-toolchain#assignedURI': {
      '@id': 'http://example.org/id/property/1',
    },
    'https://implementatie.data.vlaanderen.be/ns/oslo-toolchain#vocLabel': {
      '@value': 'myProperty',
      '@language': 'nl',
    },
    'http://www.w3.org/2000/01/rdf-schema#domain': {
      '@id': 'http://example.org/.well-known/id/class/1',
    },
    'http://www.w3.org/2000/01/rdf-schema#range': {
      '@id': 'http://www.w3.org/2001/XMLSchema#string',
    },
  },
];

export const baseDataWithSubClass = [
  {
    '@id': 'http://example.org/.well-known/id/class/1',
    '@type': 'http://www.w3.org/2000/01/rdf-schema#Class',
    'https://implementatie.data.vlaanderen.be/ns/oslo-toolchain#assignedURI': {
      '@id': 'http://example.org/id/class/1',
    },
    'https://implementatie.data.vlaanderen.be/ns/oslo-toolchain#vocLabel': {
      '@value': 'myLabel',
      '@language': 'nl',
    },
    'https://implementatie.data.vlaanderen.be/ns/oslo-toolchain#apDefinition': {
      '@value': 'myDescription',
      '@language': 'nl',
    },
  },
  {
    '@id': 'http://example.org/.well-known/id/class/2',
    '@type': 'http://www.w3.org/2000/01/rdf-schema#Class',
    'https://implementatie.data.vlaanderen.be/ns/oslo-toolchain#assignedURI': {
      '@id': 'http://example.org/id/class/2',
    },
    'https://implementatie.data.vlaanderen.be/ns/oslo-toolchain#vocLabel': {
      '@value': 'myLabel2',
      '@language': 'nl',
    },
    'https://implementatie.data.vlaanderen.be/ns/oslo-toolchain#apDefinition': {
      '@value': 'myDescription2',
      '@language': 'nl',
    },
    'http://www.w3.org/2000/01/rdf-schema#subClassOf': {
      '@id': 'http://example.org/.well-known/id/class/1',
    },
  },
];
