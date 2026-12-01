/* Explicit local academic default. Release builds must supply reviewed public config. */
Object.defineProperty(window, 'ParkFinderRuntimeConfig', { value: Object.freeze({ version: 1, mode: 'ACADEMIC_LOCAL' }), writable: false, configurable: false });
