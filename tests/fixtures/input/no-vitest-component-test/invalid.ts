import { render as renderDom } from '@testing-library/vue'
import { mount, shallowMount as shallow } from '@vue/test-utils'
import * as utils from '@vue/test-utils'
import { test } from 'vitest'
import { render } from 'vitest-browser-vue'
import * as browser from 'vitest-browser-vue/pure'
import Counter from './Counter.vue'

test('renders the counter', async () => {
  mount(Counter)
  mount!(Counter)
  ;(mount as typeof mount)(Counter)
  utils[`mount`](Counter)
  ;(utils!.shallowMount as typeof shallow)!(Counter)
  shallow(Counter)
  utils.mount(Counter, { shallow: true })
  utils['shallowMount']?.(Counter)
  renderDom(Counter)
  await render(Counter)
  await browser.render(Counter)
})
