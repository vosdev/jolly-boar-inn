/** `vite.config.ts`: the contents of `/VERSION`, the one place the app's version lives. */
declare const __APP_VERSION__: string

/** `vite.config.ts`: the commit this bundle was built from and its Unix time; null in dev. */
declare const __APP_BUILD__: { commit: string; timestamp: number } | null

/** `vite.config.ts`: the contents of `/CHANGELOG.md`, loaded lazily with the changelog sheet. */
declare module 'virtual:changelog' {
  const markdown: string
  export default markdown
}
