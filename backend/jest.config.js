module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    // Paquetes solo-ESM de node_modules (ver jest.esm-transform.js).
    'node_modules[\\\\/](@scure|@noble)[\\\\/].+\\.js$': '<rootDir>/../jest.esm-transform.js',
    '^.+\\.(t|j)s$': 'ts-jest',
  },
  transformIgnorePatterns: ['[\\\\/]node_modules[\\\\/](?!(@scure|@noble)[\\\\/])'],
  collectCoverageFrom: [
    '**/*.(t|j)s',
  ],
  coverageDirectory: '../coverage',
  testEnvironment: 'node',
};
