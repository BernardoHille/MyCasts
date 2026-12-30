// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Cover, Switch, Select } from '@/ui/base'
afterEach(cleanup)
it('substitui arte inacessível por iniciais e não envia nomes para servidores de capas', () => {
  const view = render(<Cover src="/demo/horizonte-400.webp" name="Horizonte Sul" />)
  fireEvent.error(view.container.querySelector('img')!)
  expect(screen.getByText('HS')).toBeTruthy()
  view.rerender(<Cover src="https://invalido.example/foto" name="Outra Capa" />)
  expect(view.container.querySelector('img')).toBeNull()
  expect(screen.getByText('OC')).toBeTruthy()
})
it('identifica e altera controles por rótulo para tecnologias assistivas', () => {
  const change = vi.fn()
  render(
    <>
      <Switch label="Salvar buscas" active={false} onChange={change} />
      <Select
        value="light"
        label="Tema"
        options={{ dark: 'Escuro', light: 'Claro' }}
        onChange={change}
      />
    </>,
  )
  fireEvent.click(screen.getByRole('switch', { name: 'Salvar buscas' }))
  expect(change).toHaveBeenCalledWith(true)
  fireEvent.change(screen.getByLabelText('Tema'), { target: { value: 'dark' } })
  expect(change).toHaveBeenCalledWith('dark')
})
