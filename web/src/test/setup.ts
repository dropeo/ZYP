import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// Os testes existentes verificam os textos em português
sessionStorage.setItem('atlas.lang', 'pt')

afterEach(() => cleanup())
