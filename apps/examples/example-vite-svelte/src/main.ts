import { mount } from 'svelte'
import App from './App.svelte'
import './app.css'

const target = document.getElementById('app')
if (!target)
  throw new Error('The Svelte starter requires an #app mount element.')
mount(App, { target, props: { initialQuery: window.location.search } })
