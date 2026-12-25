import { describe, expect, it } from 'vitest';
import { cityName, placeText } from '../src/index.js';

describe('places', () => {
  it('names a city in the reader’s language, however it was typed', () => {
    for (const typed of ['Wenzhou', ' wenzhou ', '温州', '温州市']) expect([cityName(typed, 'en'), cityName(typed, 'zh')]).toEqual(['Wenzhou', '温州']);
    expect(cityName('Leon, Guanajuato', 'zh')).toBe('瓜纳华托州莱昂');
    expect(cityName("Xi'an", 'zh')).toBe('西安');
  });
  it('leaves a place it does not know as it was typed', () => { expect(cityName('Smallville', 'zh')).toBe('Smallville'); });
  it('orders the place as each language does', () => {
    expect(placeText('Wenzhou', 'China', 'en')).toBe('Wenzhou, China');
    expect(placeText('Wenzhou', '中国', 'zh')).toBe('中国温州');
    expect(placeText('Smallville', '美国', 'zh')).toBe('美国 Smallville');
    expect(placeText(null, 'China', 'en')).toBe('China');
    expect(placeText('香港', '香港', 'zh')).toBe('香港');
  });
});
