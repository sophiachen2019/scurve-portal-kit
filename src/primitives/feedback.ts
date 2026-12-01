/**
 * Feedback and Contact Us dialogs.
 *
 * Every portal offers both, and before this each had its own: causal's sent
 * through its API but closed itself 1.5 seconds after sending and left its
 * button disabled on "Submitting...", so a second visit found a dead form;
 * forecasting's showed a success message and sent nothing at all. One
 * implementation, styled after causal's, so an operator who uses two portals
 * sees one behaviour:
 *
 * - Nothing closes on its own. A sent message turns the dialog into a
 *   confirmation the visitor dismisses, with a way to send another.
 * - A send in flight cannot be repeated, and every outcome (sent, failed,
 *   dismissed) leaves the form usable again.
 * - Enter in a text field never sends; only the button does.
 * - Telemetry gets lengths, categories and ratings, never names, emails or text.
 *
 * The dialogs reach the network only through the `submitFeedback` and
 * `submitContact` callbacks the portal passes, so each portal keeps its own API
 * client and endpoint. Styles are in `@scurve/portal-kit/feedback.css`.
 */

import { escapeHtml } from './dom.js';

export interface FeedbackCategory {
  value: string;
  label: string;
}

export interface FeedbackPayload {
  rating: number | null;
  category: string;
  comments: string;
  email: string | null;
}

export interface ContactPayload {
  name: string;
  email: string;
  message: string;
}

/** What a submit callback may resolve to; `message` replaces the default thanks. */
export interface SubmitResult {
  message?: string;
}

export interface FeedbackWidgetOptions {
  /** Product name used in the dialogs' copy: "Causal Agent", "Forecasting Agent". */
  product: string;
  /** Buttons that open each dialog. Either may be null when a portal offers only one. */
  feedbackTrigger?: HTMLElement | null;
  contactTrigger?: HTMLElement | null;
  /** Feedback categories, first is the default. */
  categories?: readonly FeedbackCategory[];
  /** One sentence above the feedback form. */
  feedbackIntro?: string;
  /** One sentence above the contact form. */
  contactIntro?: string;
  /** The product website shown in the contact dialog. Defaults to scurvedata.com. */
  websiteUrl?: string;
  submitFeedback: (payload: FeedbackPayload) => Promise<SubmitResult | void>;
  submitContact: (payload: ContactPayload) => Promise<SubmitResult | void>;
  /** Telemetry hook. Properties never include names, emails or free text. */
  onEvent?: (name: string, properties: Record<string, string | number | boolean | null>) => void;
  /** Where the dialogs are mounted. Defaults to document.body. */
  root?: HTMLElement;
}

export interface FeedbackWidgets {
  openFeedback: () => void;
  openContact: () => void;
  /** Removes the dialogs and the trigger listeners. */
  destroy: () => void;
}

export const DEFAULT_FEEDBACK_CATEGORIES: readonly FeedbackCategory[] = [
  { value: 'general', label: 'General thoughts' },
  { value: 'bug', label: 'Bug report / error' },
  { value: 'suggestion', label: 'Feature suggestion' },
];

const RATINGS: readonly [number, string, string][] = [
  [1, 'Awful', '😭'],
  [2, 'Bad', '😕'],
  [3, 'Okay', '😐'],
  [4, 'Good', '🙂'],
  [5, 'Amazing', '😍'],
];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

let mounted = 0;

function message(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return 'The message could not be sent. Please try again.';
}

export function createFeedbackWidgets(options: FeedbackWidgetOptions): FeedbackWidgets {
  const id = `sc-fb-${++mounted}`;
  const root = options.root ?? document.body;
  const product = escapeHtml(options.product);
  const categories = options.categories?.length ? options.categories : DEFAULT_FEEDBACK_CATEGORIES;
  const website = options.websiteUrl ?? 'https://www.scurvedata.com';
  const websiteLabel = website.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const emit = options.onEvent ?? (() => {});
  const feedbackIntro = options.feedbackIntro
    ?? `Your feedback helps us improve the ${options.product}. Thank you for trying it!`;
  const contactIntro = options.contactIntro
    ?? `Get in touch about the ${options.product}, design partnerships, or technical collaboration.`;

  const host = document.createElement('div');
  host.className = 'sc-fb-host';
  host.innerHTML = `
    <div class="sc-fb-overlay" id="${id}-feedback" hidden>
      <div class="sc-fb-dialog" role="dialog" aria-modal="true" aria-labelledby="${id}-feedback-title">
        <div class="sc-fb-header">
          <span class="sc-fb-badge">Feedback</span>
          <h2 class="sc-fb-title" id="${id}-feedback-title">Share your thoughts</h2>
          <button type="button" class="sc-fb-close" data-close aria-label="Close feedback">&times;</button>
        </div>
        <div class="sc-fb-body" data-form>
          <p class="sc-fb-intro">${escapeHtml(feedbackIntro)}</p>
          <div class="sc-fb-field">
            <span class="sc-fb-label" id="${id}-rating-label">How is your experience?</span>
            <div class="sc-fb-ratings" role="radiogroup" aria-labelledby="${id}-rating-label">
              ${RATINGS.map(([value, title, emoji]) => `<button type="button" class="sc-fb-rating" role="radio"
                aria-checked="false" data-rating="${value}" title="${title}" aria-label="${title}">${emoji}</button>`).join('')}
            </div>
          </div>
          <div class="sc-fb-field">
            <label class="sc-fb-label" for="${id}-category">Category</label>
            <select class="sc-fb-input" id="${id}-category">
              ${categories.map((c) => `<option value="${escapeHtml(c.value)}">${escapeHtml(c.label)}</option>`).join('')}
            </select>
          </div>
          <div class="sc-fb-field">
            <label class="sc-fb-label" for="${id}-comments">Comments</label>
            <textarea class="sc-fb-input sc-fb-textarea" id="${id}-comments" rows="4" maxlength="5000"
              placeholder="Tell us what you liked, disliked, or any errors you encountered…"></textarea>
          </div>
          <div class="sc-fb-field">
            <label class="sc-fb-label" for="${id}-feedback-email">Your email (optional)</label>
            <input class="sc-fb-input" id="${id}-feedback-email" type="email" autocomplete="email" maxlength="320"
              placeholder="you@example.com" />
          </div>
          <button type="button" class="sc-fb-submit" data-submit>Submit feedback</button>
          <p class="sc-fb-status" data-status role="status" aria-live="polite"></p>
        </div>
        <div class="sc-fb-body sc-fb-done" data-done hidden>
          <div class="sc-fb-check" aria-hidden="true">✓</div>
          <p class="sc-fb-done-text" data-done-text></p>
          <div class="sc-fb-actions">
            <button type="button" class="sc-fb-secondary" data-again>Send more feedback</button>
            <button type="button" class="sc-fb-submit" data-close>Close</button>
          </div>
        </div>
      </div>
    </div>
    <div class="sc-fb-overlay" id="${id}-contact" hidden>
      <div class="sc-fb-dialog" role="dialog" aria-modal="true" aria-labelledby="${id}-contact-title">
        <div class="sc-fb-header">
          <span class="sc-fb-badge">S-Curve</span>
          <h2 class="sc-fb-title" id="${id}-contact-title">Contact S-Curve Data</h2>
          <button type="button" class="sc-fb-close" data-close aria-label="Close contact form">&times;</button>
        </div>
        <div class="sc-fb-body" data-form>
          <p class="sc-fb-intro">${escapeHtml(contactIntro)}</p>
          <div class="sc-fb-website">
            <span class="sc-fb-label">Product website</span>
            <a href="${escapeHtml(website)}" target="_blank" rel="noopener">${escapeHtml(websiteLabel)} ↗</a>
          </div>
          <div class="sc-fb-field">
            <label class="sc-fb-label" for="${id}-name">Name</label>
            <input class="sc-fb-input" id="${id}-name" type="text" autocomplete="name" maxlength="120"
              placeholder="Your name" />
          </div>
          <div class="sc-fb-field">
            <label class="sc-fb-label" for="${id}-contact-email">Email address</label>
            <input class="sc-fb-input" id="${id}-contact-email" type="email" autocomplete="email" maxlength="320"
              placeholder="you@example.com" />
          </div>
          <div class="sc-fb-field">
            <label class="sc-fb-label" for="${id}-message">Message</label>
            <textarea class="sc-fb-input sc-fb-textarea" id="${id}-message" rows="4" maxlength="5000"
              placeholder="Tell us what you want to explore with S-Curve Data…"></textarea>
          </div>
          <button type="button" class="sc-fb-submit" data-submit>Send message</button>
          <p class="sc-fb-status" data-status role="status" aria-live="polite"></p>
        </div>
        <div class="sc-fb-body sc-fb-done" data-done hidden>
          <div class="sc-fb-check" aria-hidden="true">✓</div>
          <p class="sc-fb-done-text" data-done-text></p>
          <div class="sc-fb-actions">
            <button type="button" class="sc-fb-secondary" data-again>Send another message</button>
            <button type="button" class="sc-fb-submit" data-close>Close</button>
          </div>
        </div>
      </div>
    </div>`;
  root.appendChild(host);

  const q = <T extends Element>(scope: ParentNode, selector: string): T => {
    const found = scope.querySelector<T>(selector);
    if (!found) throw new Error(`Feedback widget is missing ${selector}`);
    return found;
  };

  interface Dialog {
    overlay: HTMLElement;
    form: HTMLElement;
    done: HTMLElement;
    submit: HTMLButtonElement;
    status: HTMLElement;
    label: string;
    busyLabel: string;
    reset: () => void;
  }

  function dialog(overlay: HTMLElement, label: string, busyLabel: string, reset: () => void): Dialog {
    return { overlay, form: q(overlay, '[data-form]'), done: q(overlay, '[data-done]'),
             submit: q(overlay, '[data-form] [data-submit]'), status: q(overlay, '[data-status]'),
             label, busyLabel, reset };
  }

  const feedbackOverlay = q<HTMLElement>(host, `#${id}-feedback`);
  const contactOverlay = q<HTMLElement>(host, `#${id}-contact`);
  const ratingButtons = [...feedbackOverlay.querySelectorAll<HTMLButtonElement>('[data-rating]')];
  const category = q<HTMLSelectElement>(feedbackOverlay, `#${id}-category`);
  const comments = q<HTMLTextAreaElement>(feedbackOverlay, `#${id}-comments`);
  const feedbackEmail = q<HTMLInputElement>(feedbackOverlay, `#${id}-feedback-email`);
  const name = q<HTMLInputElement>(contactOverlay, `#${id}-name`);
  const contactEmail = q<HTMLInputElement>(contactOverlay, `#${id}-contact-email`);
  const contactMessage = q<HTMLTextAreaElement>(contactOverlay, `#${id}-message`);
  let rating: number | null = null;

  const selectRating = (value: number | null) => {
    rating = value;
    for (const button of ratingButtons) {
      const on = Number(button.dataset.rating) === value;
      button.classList.toggle('active', on);
      button.setAttribute('aria-checked', String(on));
    }
  };

  const feedback = dialog(feedbackOverlay, 'Submit feedback', 'Submitting…', () => {
    selectRating(null);
    category.selectedIndex = 0;
    comments.value = '';
    feedbackEmail.value = '';
  });
  const contact = dialog(contactOverlay, 'Send message', 'Sending…', () => {
    name.value = '';
    contactEmail.value = '';
    contactMessage.value = '';
  });

  const setStatus = (d: Dialog, text: string, tone: '' | 'error' = '') => {
    d.status.textContent = text;
    d.status.className = `sc-fb-status${tone ? ` ${tone}` : ''}`;
  };

  /** The form, ready to fill: never disabled, never mid-send, no stale message. */
  const showForm = (d: Dialog) => {
    d.done.hidden = true;
    d.form.hidden = false;
    d.submit.disabled = false;
    d.submit.textContent = d.label;
    setStatus(d, '');
  };

  let lastFocus: Element | null = null;
  const open = (d: Dialog, event: string) => {
    if (!d.overlay.hidden) return;
    lastFocus = document.activeElement;
    // A dialog closed after a send reopens on an empty form, not on the confirmation.
    if (!d.done.hidden) { d.reset(); showForm(d); }
    d.overlay.hidden = false;
    document.documentElement.classList.add('sc-fb-open');
    q<HTMLElement>(d.form, 'button, input, select, textarea').focus();
    emit(event, {});
  };
  const close = (d: Dialog) => {
    if (d.overlay.hidden) return;
    d.overlay.hidden = true;
    if (feedbackOverlay.hidden && contactOverlay.hidden) document.documentElement.classList.remove('sc-fb-open');
    if (lastFocus instanceof HTMLElement) lastFocus.focus();
  };

  const sent = (d: Dialog, text: string) => {
    d.reset();
    showForm(d);
    d.form.hidden = true;
    d.done.hidden = false;
    q<HTMLElement>(d.done, '[data-done-text]').textContent = text;
    q<HTMLElement>(d.done, '[data-close]').focus();
  };

  async function send<T>(d: Dialog, payload: T, submitter: (p: T) => Promise<SubmitResult | void>,
                         fallback: string): Promise<boolean> {
    if (d.submit.disabled) return false;
    d.submit.disabled = true;
    d.submit.textContent = d.busyLabel;
    setStatus(d, '');
    try {
      const result = await submitter(payload);
      sent(d, (result && result.message) || fallback);
      return true;
    } catch (error) {
      d.submit.disabled = false;
      d.submit.textContent = d.label;
      setStatus(d, `Not sent: ${message(error)}`, 'error');
      return false;
    }
  }

  for (const button of ratingButtons) {
    button.addEventListener('click', () => {
      const value = Number(button.dataset.rating);
      selectRating(rating === value ? null : value);
    });
  }

  feedback.submit.addEventListener('click', async () => {
    const text = comments.value.trim();
    const email = feedbackEmail.value.trim();
    if (!text) { setStatus(feedback, 'Please add a comment before submitting.', 'error'); comments.focus(); return; }
    if (email && !EMAIL.test(email)) {
      setStatus(feedback, 'Please enter a valid email, or leave it empty.', 'error'); feedbackEmail.focus(); return;
    }
    const chosen = category.value;
    const rated = rating;
    const ok = await send(feedback, { rating: rated, category: chosen, comments: text, email: email || null },
                          options.submitFeedback, 'Thank you! Your feedback was sent.');
    emit(ok ? 'feedback_submitted' : 'feedback_failed',
         { category: chosen, rating: rated, text_length: text.length, with_email: Boolean(email) });
  });

  contact.submit.addEventListener('click', async () => {
    const payload = { name: name.value.trim(), email: contactEmail.value.trim(), message: contactMessage.value.trim() };
    if (!payload.name || !payload.email || !payload.message) {
      setStatus(contact, 'Please fill in your name, email and message.', 'error'); return;
    }
    if (!EMAIL.test(payload.email)) { setStatus(contact, 'Please enter a valid email address.', 'error'); contactEmail.focus(); return; }
    const length = payload.message.length;
    const ok = await send(contact, payload, options.submitContact, "Thank you! Your message was sent. We'll reply by email.");
    emit(ok ? 'contact_form_submitted' : 'contact_form_failed', { message_length: length });
  });

  for (const d of [feedback, contact]) {
    d.overlay.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      if (target === d.overlay || target.closest('[data-close]')) close(d);
      else if (target.closest('[data-again]')) { showForm(d); q<HTMLElement>(d.form, 'button, input, select, textarea').focus(); }
    });
    // Enter submits nothing: a form element is never used, and Enter in an input is swallowed.
    d.overlay.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { event.stopPropagation(); close(d); }
      else if (event.key === 'Enter' && (event.target as HTMLElement).tagName === 'INPUT') event.preventDefault();
    });
  }

  const openFeedback = () => open(feedback, 'feedback_opened');
  const openContact = () => open(contact, 'contact_modal_opened');
  options.feedbackTrigger?.addEventListener('click', openFeedback);
  options.contactTrigger?.addEventListener('click', openContact);

  return {
    openFeedback,
    openContact,
    destroy() {
      options.feedbackTrigger?.removeEventListener('click', openFeedback);
      options.contactTrigger?.removeEventListener('click', openContact);
      document.documentElement.classList.remove('sc-fb-open');
      host.remove();
    },
  };
}
