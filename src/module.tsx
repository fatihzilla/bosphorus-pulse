import { AppPlugin } from '@grafana/data';
import { AboutPage } from './pages/AboutPage';

export const plugin = new AppPlugin<{}>().setRootPage(AboutPage);
