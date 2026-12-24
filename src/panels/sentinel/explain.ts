import { AnomalyEvent } from '../../shared/engine/audit';
import { Influence } from '../../shared/engine/detector';
import { Language } from './types';

export interface Explanation {
  title: string;
  what: string;
  shape: string;
  verdict: string;
  basis: string;
}

interface Context {
  language: Language;
  value: (n: number) => string;
  time: (t: number) => string;
}

const seconds = (ms: number) => Math.max(1, Math.round(ms / 1000));

function duration(ms: number, language: Language): string {
  const s = seconds(ms);
  const [n, en, tr] =
    s < 120
      ? [s, 's', 'saniye']
      : s < 7200
        ? [Math.round(s / 60), 'min', 'dakika']
        : [Math.round(s / 3600), 'h', 'saat'];
  return `${n} ${language === 'tr' ? tr : en}`;
}

const TITLES = {
  en: { spike: 'Spike', shift: 'Level shift', freeze: 'Frozen reading' },
  tr: { spike: 'Ani sıçrama', shift: 'Seviye kayması', freeze: 'Donmuş ölçüm' },
};

const BASIS: Record<Language, Record<Influence, string>> = {
  en: {
    latest: 'the latest level',
    trend: 'the last few steps',
    history: 'the older readings',
    clock: 'the time of day',
  },
  tr: { latest: 'son seviye', trend: 'son birkaç adım', history: 'daha eski ölçümler', clock: 'günün saati' },
};

export const eventTitle = (event: AnomalyEvent, language: Language) => TITLES[language][event.shape];

/**
 * Turns the numbers behind an event into plain sentences. Every figure comes
 * from the detector, so the text cannot claim anything the model did not measure.
 */
export function explain(event: AnomalyEvent, { language, value, time }: Context): Explanation {
  const { peak, agreeing, compared } = event;
  const above = peak.value >= peak.expected;
  const gap = value(Math.abs(peak.value - peak.expected));
  const times = peak.severity >= 10 ? Math.round(peak.severity) : Math.round(peak.severity * 10) / 10;
  const lasted = duration(event.end - event.start, language);
  const title = eventTitle(event, language);
  const main = peak.influences[0]?.name;

  if (language === 'tr') {
    return {
      title,
      what:
        event.shape === 'freeze'
          ? `${event.series}: ölçüm ${value(peak.value)} değerinde takılı kaldı (saat ${time(event.start)}).`
          : `${event.series}: saat ${time(peak.time)} ölçümü ${value(peak.value)}. Modelin beklediği ${value(peak.expected)}, normal aralık ${value(peak.low)} – ${value(peak.high)}. Fark ${gap} (${above ? 'yukarı' : 'aşağı'}), olağan hatanın ${times} katı.`,
      shape: {
        spike: 'Değer bir anda değişti, sonra eski düzeyine döndü.',
        shift: 'Seviye değişti ve hemen geri dönmedi.',
        freeze: `Değer ${lasted} boyunca hiç oynamadı. Çalışan bir sensörde her zaman küçük oynamalar olur.`,
      }[event.shape],
      verdict:
        event.shape === 'freeze'
          ? 'Büyük olasılıkla sensör takıldı. Önce bu sensörü kontrol edin.'
          : event.verdict === 'city'
            ? `Diğer ${compared} istasyonun ${agreeing.length} tanesi aynı anda değişti (${agreeing.join(', ')}). Bu, sensör arızası değil, bölgede gerçek bir değişim olabilir.`
            : event.verdict === 'sensor'
              ? `Diğer ${compared} istasyonun ${agreeing.length} tanesi aynı anda değişti. Sorun büyük olasılıkla bu sensörde.`
              : 'Karşılaştırmak için en az iki seri daha gerekli.',
      basis: main ? `Tahminin ana dayanağı: ${BASIS.tr[main]}.` : '',
    };
  }
  return {
    title,
    what:
      event.shape === 'freeze'
        ? `${event.series} got stuck at ${value(peak.value)} around ${time(event.start)}.`
        : `${event.series} read ${value(peak.value)} at ${time(peak.time)}. The model expected ${value(peak.expected)}, with a normal range of ${value(peak.low)} to ${value(peak.high)}. That is ${gap} ${above ? 'above' : 'below'} the forecast, ${times} times the usual error.`,
    shape: {
      spike: 'The value jumped and then came back.',
      shift: 'The level moved and did not come back right away.',
      freeze: `The value did not move for ${lasted}. A working sensor always shows some noise.`,
    }[event.shape],
    verdict:
      event.shape === 'freeze'
        ? 'The sensor is probably stuck. Check this sensor first.'
        : event.verdict === 'city'
          ? `${agreeing.length} of ${compared} other stations changed at the same moment (${agreeing.join(', ')}). This looks like a real change in the area, not a broken sensor.`
          : event.verdict === 'sensor'
            ? `${agreeing.length} of ${compared} other stations changed at the same moment. The problem is probably in this sensor.`
            : 'At least two more series are needed to compare.',
    basis: main ? `The forecast relied mostly on ${BASIS.en[main]}.` : '',
  };
}
