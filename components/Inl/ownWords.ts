// K24c (BL256): the words for the stages a log has settings of its own for (the log's card, the Inspector's Advanced).
import '../../lib/ui/i18nRegister/inlLater3';
import type { TFunc } from '../../lib/ui/i18n';
import type { OwnStages } from './stageEdit';

export const ownWords = (t: TFunc, own: OwnStages): string => (['steps', 'levels'] as const).filter((k) => own[k]).map((k) => t(`inl.own.${k}`)).join(', ');
