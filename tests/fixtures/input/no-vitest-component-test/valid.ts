import type { VueWrapper } from '@vue/test-utils'
import { type MountingOptions, flushPromises, mount } from '@vue/test-utils'
import * as utils from '@vue/test-utils'
import { expect, test } from 'vitest'
import { render } from './format'

type MountOptions = MountingOptions<unknown>
type MountFunction = typeof mount
type MountedComponent = VueWrapper | undefined

test('runs helpers', async () => {
  await flushPromises()
  await utils.flushPromises()
  await utils[`flushPromises`]()
  expect(mount as typeof mount).toBeTypeOf('function')
  render('text')
  Object.keys(utils)
  expect(mount).toBeTypeOf('function')
})

function callMount(mount: () => void) {
  mount()
}

function callUtils(utils: { mount: () => void }) {
  utils.mount()
}

function callDynamic(method: 'mount' | 'shallowMount') {
  utils[`${method}`]({})
}
