import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import VersePicker from './VersePicker'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key, opts) => opts?.defaultValue && !key.startsWith('verse_search') ? opts.defaultValue : key,
  }),
}))

const sections = [
  { title: 'Plot', passages: [{ gospel: 'mark', reference: 'Mark 14:1-2' }] },
  { title: 'Anointing', passages: [{ gospel: 'mark', reference: 'Mark 14:3-9' }] },
  { title: 'The twelve', passages: [{ gospel: 'mark', reference: 'Mark 3:13-19' }, { gospel: 'luke', reference: 'Luke 6:12-16' }] },
]

const setup = () => {
  const onSelect = vi.fn()
  const onClose = vi.fn()
  render(<VersePicker sections={sections} onSelect={onSelect} onClose={onClose} />)
  return { onSelect, onClose }
}

describe('VersePicker', () => {
  it('walks book > chapter > verses and opens the matching section', () => {
    const { onSelect, onClose } = setup()

    fireEvent.click(within(screen.getByTestId('book-grid')).getByText('mark'))
    expect(within(screen.getByTestId('chapter-grid')).getAllByRole('button')).toHaveLength(16)

    fireEvent.click(within(screen.getByTestId('chapter-grid')).getByText('14'))
    expect(within(screen.getByTestId('verse-list-from')).getAllByRole('button')).toHaveLength(72)
    expect(within(screen.getByTestId('verse-results')).getAllByRole('button')).toHaveLength(2)

    fireEvent.click(within(screen.getByTestId('verse-list-from')).getByText('3'))
    fireEvent.click(within(screen.getByTestId('verse-list-to')).getByText('7'))
    expect(screen.getByRole('textbox').value).toBe('mark 14:3-7')

    const results = within(screen.getByTestId('verse-results')).getAllByRole('button')
    expect(results).toHaveLength(1)
    fireEvent.click(results[0])
    expect(onSelect).toHaveBeenCalledWith(1, 'mark')
    expect(onClose).toHaveBeenCalled()
  })

  it('accepts a typed reference and Enter opens the first match', () => {
    const { onSelect } = setup()
    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value: 'Marcos 3:13-31' } })
    expect(within(screen.getByTestId('verse-results')).getByText(/The twelve/)).toBeTruthy()
    fireEvent.submit(input.closest('form'))
    expect(onSelect).toHaveBeenCalledWith(2, 'mark')
  })

  it('closes on Escape', () => {
    const { onClose } = setup()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })
})
