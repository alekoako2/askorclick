import { defineConfig } from 'vitest/config';

/** Where React 18 lives, so the React tests run on both versions the package takes. */
const react18 = (name: string) =>
  new URL(`./tests/react18/node_modules/${name}`, import.meta.url).pathname;

export default defineConfig({
  test: {
    restoreMocks: true,
    projects: [
      { extends: true, test: { name: 'core', include: ['tests/core/*.test.ts'] } },
      {
        extends: true,
        test: {
          name: 'react 19',
          include: ['tests/react/*.test.tsx'],
          environment: 'happy-dom',
        },
      },
      {
        extends: true,
        resolve: {
          alias: [
            { find: /^react$/, replacement: `${react18('react')}/index.js` },
            { find: /^react\/jsx-runtime$/, replacement: `${react18('react')}/jsx-runtime.js` },
            {
              find: /^react\/jsx-dev-runtime$/,
              replacement: `${react18('react')}/jsx-dev-runtime.js`,
            },
            { find: /^react-dom\/client$/, replacement: `${react18('react-dom')}/client.js` },
            {
              find: /^react-dom\/server$/,
              replacement: `${react18('react-dom')}/server.node.js`,
            },
          ],
        },
        test: {
          name: 'react 18',
          include: ['tests/react/*.test.tsx'],
          environment: 'happy-dom',
        },
      },
    ],
  },
});
