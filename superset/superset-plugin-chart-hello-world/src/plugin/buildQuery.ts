import { buildQueryContext, QueryFormData } from '@superset-ui/core';

/** One row per time and series, oldest first. */
export default function buildQuery(formData: QueryFormData) {
  const { time_column: time, series_column: series, metric } = formData;
  return buildQueryContext(formData, base => [
    {
      ...base,
      columns: [time, series].filter(Boolean),
      metrics: [metric],
      orderby: [[time, true]],
    },
  ]);
}
