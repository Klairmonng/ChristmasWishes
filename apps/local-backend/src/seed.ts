import type { Category, Child } from '@cw/core';

// Fictional children for local testing only.
const rows: [string, number, Category, string, string, string][] = [
  ['Мария', 7, 'toy', 'Комплект LEGO Friends', 'LEGO Friends комплет', 'A LEGO Friends set'],
  ['Иван', 5, 'toy', 'Дървен влак с релси', 'Дрвен воз со шини', 'A wooden train set'],
  ['Елена', 9, 'creative', 'Комплект за рисуване с акварелни бои', 'Комплет за цртање со акварелни бои', 'A watercolour painting set'],
  ['Георги', 11, 'sport', 'Футболна топка и кори', 'Фудбалска топка и штитници', 'A football and shin guards'],
  ['Виктория', 4, 'toy', 'Плюшено мече', 'Плишано мече', 'A teddy bear'],
  ['Николай', 8, 'book', 'Енциклопедия за космоса', 'Енциклопедија за вселената', 'A space encyclopedia'],
  ['Ани', 6, 'toy', 'Кукла с дрешки', 'Кукла со облеки', 'A doll with clothes'],
  ['Стефан', 12, 'sport', 'Ролери, номер 38', 'Ролерки, број 38', 'Roller skates, EU size 38'],
  ['Йоана', 3, 'toy', 'Музикална играчка', 'Музичка играчка', 'A musical toy'],
  ['Димитър', 10, 'creative', 'Комплект за научни експерименти', 'Комплет за научни експерименти', 'A science experiment kit'],
  ['Габриела', 13, 'clothing', 'Зимна шапка и ръкавици', 'Зимска капа и ракавици', 'A winter hat and gloves'],
  ['Александър', 7, 'toy', 'Кола с дистанционно', 'Автомобил на далечинско', 'A remote-control car'],
  ['Калина', 5, 'book', 'Книжка с приказки', 'Книга со бајки', 'A book of fairy tales'],
  ['Мартин', 9, 'toy', 'Магнитен конструктор', 'Магнетен конструктор', 'A magnetic building set'],
  ['Цветелина', 11, 'creative', 'Комплект за правене на гривни', 'Комплет за правење нараквици', 'A bracelet-making kit'],
  ['Борис', 6, 'sport', 'Детска каска за колело', 'Детски шлем за велосипед', "A kids' bike helmet"],
  ['Ралица', 8, 'toy', 'Настолна игра за цялото семейство', 'Друштвена игра за цело семејство', 'A family board game'],
  ['Христо', 4, 'toy', 'Камион с багер', 'Камион со багер', 'A toy truck with a digger'],
  ['Десислава', 10, 'book', 'Книги с приключения', 'Книги со авантури', 'Adventure books'],
  ['Петър', 12, 'creative', 'Скицник и моливи за рисуване', 'Скицник и моливи за цртање', 'A sketchbook and drawing pencils'],
  ['Симона', 2, 'toy', 'Мека книжка с картинки', 'Мека книшка со слики', 'A soft picture book'],
  ['Любомир', 14, 'sport', 'Баскетболна топка', 'Кошаркарска топка', 'A basketball'],
  ['Теодора', 7, 'clothing', 'Топъл пуловер, ръст 122', 'Топол џемпер, големина 122', 'A warm jumper, size 122'],
  ['Васил', 9, 'toy', 'Пъзел от 500 части', 'Сложувалка од 500 делови', 'A 500-piece puzzle'],
  ['Ива', 6, 'creative', 'Пластилин и формички', 'Пластелин и формички', 'Play-dough with moulds'],
];

export function seedChildren(): Child[] {
  return rows.map(([firstName, age, category, bg, mk, en], i) => ({
    code: `CW-${String(i + 1).padStart(3, '0')}`,
    firstName,
    age,
    category,
    wish: { bg, mk, en },
    published: true,
    guardianConsent: true,
  }));
}
