import { defineConfig } from 'vocs/config'

import { sidebar } from './src/sidebar.generated.ts'

export default defineConfig({
  title: 'forge-fhevm-std',
  description: 'Reference of forge-fhevm-std, the Forge library for FHEVM tests. Local preview.',
  sidebar,
  topNav: [
    { text: 'Introduction', link: '/' },
    { text: 'Reference', link: '/reference' },
  ],
})
