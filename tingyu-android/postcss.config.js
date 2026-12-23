import { fileURLToPath } from 'node:url';

// Capacitor's three HTML entries contain no utility classes. Their React sources live in src/.
// Keep the Tailwind scan out of APK archives, test output and unrelated preview projects.
const capacitorSource = fileURLToPath(new URL('./src', import.meta.url));

export default {
  plugins: {
    '@tailwindcss/postcss': process.env.FOLIA_BUILD_TARGET === 'capacitor' ? { base: capacitorSource } : {},
    autoprefixer: {},
  },
};
