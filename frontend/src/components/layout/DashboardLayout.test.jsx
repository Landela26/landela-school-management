import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, test } from 'vitest'

import { AuthContext } from '../../context/AuthContext'
import DashboardLayout from './DashboardLayout'

const ouvrir = () => render(
  <AuthContext.Provider value={{ logout: () => {} }}>
    <MemoryRouter initialEntries={['/dashboard']}>
      <Routes>
        <Route element={<DashboardLayout />}>
          <Route path="/dashboard" element={<p>Page tableau de bord</p>} />
          <Route path="/eleves" element={<p>Page élèves</p>} />
        </Route>
      </Routes>
    </MemoryRouter>
  </AuthContext.Provider>,
)
const bouton = () => screen.getByRole('button', { name: 'Ouvrir le menu' })

test('petit écran : le menu s’ouvre, puis se ferme quand on choisit une page', async () => {
  const user = userEvent.setup()
  ouvrir()
  expect(bouton()).toHaveAttribute('aria-expanded', 'false')

  await user.click(bouton())
  expect(bouton()).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByRole('button', { name: 'Fermer le menu' })).toHaveFocus()

  await user.click(within(screen.getByRole('navigation')).getByRole('link', { name: 'Élèves' }))
  expect(screen.getByText('Page élèves')).toBeInTheDocument()
  expect(bouton()).toHaveAttribute('aria-expanded', 'false')
})

test('petit écran : Échap ferme le menu et rend le curseur au bouton', async () => {
  const user = userEvent.setup()
  ouvrir()
  await user.click(bouton())
  await user.keyboard('{Escape}')
  expect(bouton()).toHaveAttribute('aria-expanded', 'false')
  expect(bouton()).toHaveFocus()
})
