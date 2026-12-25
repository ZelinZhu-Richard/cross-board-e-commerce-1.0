import { expect, it } from 'vitest';
import { publicName } from '../src/catalog/reviews.service.js';

it.each([['Maria Lopez', 'Maria L.'], ['张伟', '张**'], ['张 伟', '张**'], ['陈嘉敏 Jamie Chen', '陈**'], ['Jamie 陈嘉敏', '陈**'], ['Madonna', 'M***'], ['  ana  maria  ruiz ', 'ana R.']])('never prints the full name of %s', (name, shown) => {
  expect(publicName(name)).toBe(shown);
});
