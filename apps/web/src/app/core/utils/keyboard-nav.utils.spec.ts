import { handleMenuKeydown, handleTablistKeydown } from './keyboard-nav.utils';

describe('keyboard-nav.utils', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('navigates enabled menu items with ArrowDown, ArrowUp, Home, and End', () => {
    const menu = document.createElement('div');
    menu.setAttribute('role', 'menu');

    const first = document.createElement('button');
    first.setAttribute('role', 'menuitem');
    first.textContent = 'First';

    const disabledBtn = document.createElement('button');
    disabledBtn.setAttribute('role', 'menuitem');
    disabledBtn.disabled = true;
    disabledBtn.textContent = 'Disabled';

    const ariaDisabledLink = document.createElement('a');
    ariaDisabledLink.setAttribute('role', 'menuitem');
    ariaDisabledLink.setAttribute('aria-disabled', 'true');
    ariaDisabledLink.textContent = 'Aria Disabled';

    const last = document.createElement('button');
    last.setAttribute('role', 'menuitem');
    last.textContent = 'Last';

    menu.append(first, disabledBtn, ariaDisabledLink, last);
    document.body.appendChild(menu);

    expect(
      handleMenuKeydown(new KeyboardEvent('keydown', { key: 'ArrowDown' }), menu),
    ).toBe(true);
    expect(document.activeElement).toBe(first);

    expect(
      handleMenuKeydown(new KeyboardEvent('keydown', { key: 'ArrowDown' }), menu),
    ).toBe(true);
    expect(document.activeElement).toBe(last);

    expect(
      handleMenuKeydown(new KeyboardEvent('keydown', { key: 'ArrowDown' }), menu),
    ).toBe(true);
    expect(document.activeElement).toBe(first);

    expect(
      handleMenuKeydown(new KeyboardEvent('keydown', { key: 'ArrowUp' }), menu),
    ).toBe(true);
    expect(document.activeElement).toBe(last);

    expect(
      handleMenuKeydown(new KeyboardEvent('keydown', { key: 'Home' }), menu),
    ).toBe(true);
    expect(document.activeElement).toBe(first);

    expect(
      handleMenuKeydown(new KeyboardEvent('keydown', { key: 'End' }), menu),
    ).toBe(true);
    expect(document.activeElement).toBe(last);
  });

  it('ignores IME composition or modified keys in menu navigation', () => {
    const menu = document.createElement('div');
    const item = document.createElement('button');
    item.setAttribute('role', 'menuitem');
    menu.appendChild(item);
    document.body.appendChild(menu);

    const imeEvent = new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      isComposing: true,
    });
    expect(handleMenuKeydown(imeEvent, menu)).toBe(false);

    const ctrlEvent = new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      ctrlKey: true,
    });
    expect(handleMenuKeydown(ctrlEvent, menu)).toBe(false);
  });

  it('navigates tabs with ArrowRight/ArrowLeft/Home/End and activates when enabled', () => {
    const tablist = document.createElement('div');
    tablist.setAttribute('role', 'tablist');

    const tab1 = document.createElement('button');
    tab1.setAttribute('role', 'tab');
    tab1.setAttribute('aria-selected', 'true');

    const tab2 = document.createElement('button');
    tab2.setAttribute('role', 'tab');
    tab2.setAttribute('aria-selected', 'false');

    const clicks: string[] = [];
    tab1.addEventListener('click', () => clicks.push('tab1'));
    tab2.addEventListener('click', () => clicks.push('tab2'));

    tablist.append(tab1, tab2);
    document.body.appendChild(tablist);
    tab1.focus();

    expect(
      handleTablistKeydown(new KeyboardEvent('keydown', { key: 'ArrowRight' }), tablist),
    ).toBe(true);
    expect(document.activeElement).toBe(tab2);
    expect(clicks).toEqual(['tab2']);

    expect(
      handleTablistKeydown(new KeyboardEvent('keydown', { key: 'ArrowLeft' }), tablist),
    ).toBe(true);
    expect(document.activeElement).toBe(tab1);
    expect(clicks).toEqual(['tab2', 'tab1']);
  });
});
