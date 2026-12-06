import {
  isImeComposing,
  isIncompleteNumberInput,
  readCheckedValue,
  readInputValue,
  readNumberValue,
} from './form-events.utils';

describe('form-events.utils', () => {
  it('detects active CJK IME composition via isComposing or keyCode 229', () => {
    const composingEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      isComposing: true,
    });
    expect(isImeComposing(composingEvent)).toBe(true);

    const legacyImeEvent = new KeyboardEvent('keydown', { key: 'Enter' });
    Object.defineProperty(legacyImeEvent, 'keyCode', { value: 229 });
    expect(isImeComposing(legacyImeEvent)).toBe(true);

    const normalEnterEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      isComposing: false,
    });
    expect(isImeComposing(normalEnterEvent)).toBe(false);
  });

  it('reads input value and checkbox checked state', () => {
    const input = document.createElement('input');
    input.value = 'Kyoto';
    expect(readInputValue({ target: input } as unknown as Event)).toBe('Kyoto');

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = true;
    expect(readCheckedValue({ target: checkbox } as unknown as Event)).toBe(true);
  });

  it('reads finite numbers and preserves current value on incomplete numeric input', () => {
    const input = document.createElement('input');
    input.type = 'number';
    input.value = '42.5';
    expect(readNumberValue({ target: input } as unknown as Event, 10)).toBe(42.5);

    input.value = '';
    expect(readNumberValue({ target: input } as unknown as Event, 10)).toBeNull();

    const fakeBadInput = {
      target: { value: '', validity: { badInput: true } },
    } as unknown as Event;
    expect(isIncompleteNumberInput(fakeBadInput)).toBe(true);
    expect(readNumberValue(fakeBadInput, 99)).toBe(99);
  });
});
