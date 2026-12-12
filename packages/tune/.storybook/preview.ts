import { withThemeByClassName } from '@storybook/addon-themes';
import { setup } from '@storybook/vue3-vite';
import { h } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import type { Decorator, Preview } from '@storybook/vue3-vite';
import { createTune } from '../src/plugin';
// First, so the ui-sdk layer comes before any other, like in the app
import '@ui-sdk/core/layer.css';
import '../src/styles/index.scss';
import './style.css';
// After the utilities in style.css, like in the app
import '../src/styles/forms.scss';

setup(app => {
  app.use(
    createRouter({
      history: createMemoryHistory(),
      routes: [
        {
          path: '/:pathMatch(.*)?',
          name: 'home',
          component: async () => h('div')
        }
      ]
    })
  );

  app.use(createTune({ linkPreviewUrl: 'https://sh5.co/api/og' }));
});

export const decorators: Decorator[] = [
  withThemeByClassName({
    themes: {
      light: 'light',
      dark: 'dark'
    },
    defaultTheme: 'light'
  })
];

const preview: Preview = {
  parameters: {
    backgrounds: {
      options: {
        dark: { name: 'dark', value: 'rgb(24, 23, 28)' },
        light: { name: 'light', value: '#ffffff' }
      }
    },
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i
      }
    },
    a11y: {
      test: 'todo'
    }
  }
};

export default preview;
