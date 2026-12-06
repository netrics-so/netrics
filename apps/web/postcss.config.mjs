// Tailwind CSS v4 (ADR 0033). The plugin only compiles stylesheets that use
// Tailwind (app/admin.css); other stylesheets pass through unchanged.
const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};

export default config;
