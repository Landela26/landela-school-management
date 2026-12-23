import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

import api from '../services/api'

const realAdapter = api.defaults.adapter

afterEach(() => {
  cleanup()
  api.defaults.adapter = realAdapter
})
