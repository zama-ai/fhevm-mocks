import { defineConfig } from 'vocs/config'

import { sidebar as pagesSidebar } from './src/sidebar.pages.generated.ts'
import { sidebar as referenceSidebar } from './src/sidebar.generated.ts'

export default defineConfig({
  title: 'forge-fhevm-std',
  description: 'The doc of forge-fhevm-std, the Forge library for FHEVM tests. Local preview.',
  // The pages of ../docs/ under /, in the sections of its SUMMARY.md; the API reference has a sidebar of its own.
  sidebar: { '/': pagesSidebar, ...referenceSidebar },
  topNav: [
    { text: 'Overview', link: '/' },
    { text: 'API reference', link: '/reference/api' },
  ],
})
