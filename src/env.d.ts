// Vite bundles imported stylesheets; TypeScript only needs to know the import is allowed.
declare module "*.css";

// The build's version, stamped by vite.config.ts (the git commit).
declare const __APP_VERSION__: string;
