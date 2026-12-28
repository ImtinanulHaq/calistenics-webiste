// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { expect, test } from 'vitest'
import { Reply } from './Coach'

test('coach renders tables and emphasis without interpreting provider HTML', () => {
  const ui = render(
    <Reply
      text={'## Routine\n|Exercise|Sets|\n|---|---|\n|**Row**|3|\n<img src=x onerror=alert(1)>'}
    />,
  )
  expect(ui.getByRole('columnheader', { name: 'Exercise' })).toBeTruthy()
  expect(ui.getByRole('cell', { name: 'Row' }).querySelector('strong')).toBeTruthy()
  expect(ui.container.querySelector('img')).toBeNull()
})
