/**
 * Как отдать готовое предложение.
 *
 * Четыре канала, и про каждый честно сказано, работает он сейчас или ещё нет.
 * Кнопка, которая делает вид, что письмо ушло, хуже отсутствующей кнопки:
 * человек уходит ждать ответа, которого не будет.
 *
 * Точка интеграции у всех одна — `DeliveryChannel.run`. Появится серверная
 * отправка почты или публичная ссылка на проект — здесь меняется одна функция
 * и флаг доступности, интерфейс не трогается.
 */

export type DeliveryKey = 'pdf' | 'save' | 'email' | 'link';

export interface DeliveryResult {
  /** Что показать человеку после успешного действия. */
  message: string;
}

export interface DeliveryChannel {
  key: DeliveryKey;
  title: string;
  hint: string;
  /** Работает ли канал прямо сейчас. */
  ready: boolean;
  /** Чего не хватает — показывается там же, где кнопка. */
  blocker?: string;
}

/**
 * Печать в PDF идёт средствами браузера: документ свёрстан под печать, поэтому
 * отдельный серверный рендер ему не нужен.
 */
export const PDF_CHANNEL: DeliveryChannel = {
  key: 'pdf',
  title: 'Сохранить PDF',
  hint: 'Документ откроется в диалоге печати — выберите «Сохранить как PDF».',
  ready: true,
};

/** Сохранение проекта работает через существующий API личного кабинета. */
export function saveChannel(authorized: boolean): DeliveryChannel {
  return {
    key: 'save',
    title: authorized ? 'Сохранить в проектах' : 'Войти и сохранить',
    hint: authorized
      ? 'Проект появится в личном кабинете — к нему можно вернуться и пересчитать.'
      : 'Проекты хранятся в личном кабинете, для этого нужен вход.',
    ready: true,
  };
}

/**
 * Отправка на почту требует серверного отправителя: SMTP, шаблон письма и
 * очередь. Ничего этого в проекте пока нет, и подделывать отправку нельзя.
 */
export const EMAIL_CHANNEL: DeliveryChannel = {
  key: 'email',
  title: 'Отправить на почту',
  hint: 'Предложение придёт письмом вместе с PDF.',
  ready: false,
  blocker: 'Отправка писем ещё не подключена на сервере.',
};

/**
 * Публичная ссылка требует эндпоинта, который отдаёт проект без авторизации по
 * одноразовому токену. В API его пока нет.
 */
export const LINK_CHANNEL: DeliveryChannel = {
  key: 'link',
  title: 'Ссылка на проект',
  hint: 'Ссылку можно отправить монтажнику или сохранить себе.',
  ready: false,
  blocker: 'Публичные ссылки на проект ещё не реализованы в API.',
};

export function deliveryChannels(authorized: boolean): DeliveryChannel[] {
  return [PDF_CHANNEL, saveChannel(authorized), EMAIL_CHANNEL, LINK_CHANNEL];
}
