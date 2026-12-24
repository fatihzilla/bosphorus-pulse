import { t, ChartMetadata, ChartPlugin } from '@superset-ui/core';
import thumbnail from '../images/thumbnail.png';
import buildQuery from './buildQuery';
import controlPanel from './controlPanel';
import transformProps from './transformProps';

export default class SupersetPluginChartHelloWorld extends ChartPlugin {
  constructor() {
    super({
      buildQuery,
      controlPanel,
      loadChart: () => import('../SentinelChart'),
      metadata: new ChartMetadata({
        description: t(
          'Learns each series with a small neural network in the browser, marks unusual moments, and says whether one sensor or the whole area changed.',
        ),
        name: t('Muhammet Fatih Engin'),
        tags: [t('Anomaly'), t('Time'), t('AI')],
        thumbnail,
      }),
      transformProps,
    });
  }
}
