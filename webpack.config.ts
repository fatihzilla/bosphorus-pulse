import CopyWebpackPlugin from 'copy-webpack-plugin';
import type { Configuration } from 'webpack';
import grafanaConfig, { type Env } from './.config/webpack/webpack.config.ts';

/** Grafana's own build, plus the logos of the plugins inside the app. */
export default async (env: Env): Promise<Configuration> => {
  const config = await grafanaConfig(env);
  config.plugins?.push(new CopyWebpackPlugin({ patterns: [{ from: '*/**/img/*.svg', to: '.' }] }));
  return config;
};
