import antfu from '@antfu/eslint-config'

export default antfu({
  formatters: true,
  react: true,
  ignores: ['public/fonts', 'src/grammar', 'worker-configuration.d.ts'],
  rules: {
    'react-refresh/only-export-components': 'off',
  },
})
