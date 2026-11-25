// Importar PRIMERO en los specs que cargan jwt.strategy: ese módulo exige
// JWT_SECRET al evaluarse. Solo para pruebas; nunca se usa en producción.
process.env.JWT_SECRET ??= 'test-secret-solo-para-specs-0123456789abcdef';

export const TEST_JWT_SECRET = process.env.JWT_SECRET;
