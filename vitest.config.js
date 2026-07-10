import { defineConfig } from 'vitest/config';

// Pruebas unitarias de la lógica JS pura (geometría/estimación). No necesitan
// DOM ni el plugin de React: corren en Node.
export default defineConfig({
    test: {
        environment: 'node',
        include: ['resources/js/**/*.{test,spec}.{js,jsx}'],
    },
});
