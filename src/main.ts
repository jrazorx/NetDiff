import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { installDefaultPolicy } from './trusted-types';

// Avant toute création de Worker.
installDefaultPolicy();

mount(App, { target: document.getElementById('app')! });
