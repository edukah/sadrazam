import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Form from '../../src/js/helpers/form.js';
import Language from '../../src/js/language/core/language.js';

// Snackbar mock (Form import ediyor)
vi.mock('../../src/js/modules/snackbar.js', () => ({
  default: { insert: vi.fn() }
}));

/**
 * Form.rules test suite.
 * Her kural fonksiyonu: (item, form, ruleValue) => null | string | object
 * null = geçerli, string/object = hata
 */
describe('Form.rules', () => {
  let form;

  beforeEach(() => {
    form = document.createElement('form');
    document.body.appendChild(form);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  // --- Yardımcı fonksiyon ---
  const createInput = (attrs = {}) => {
    const input = document.createElement('input');
    Object.entries(attrs).forEach(([key, value]) => {
      if (key === 'value') {
        input.value = value;
      } else {
        input.setAttribute(key, value);
      }
    });
    form.appendChild(input);

    return input;
  };

  const createSelect = (selectedValue = '') => {
    const select = document.createElement('select');
    const option = document.createElement('option');
    option.value = selectedValue;
    option.textContent = 'Option';
    select.appendChild(option);
    select.value = selectedValue;
    form.appendChild(select);

    return select;
  };

  // --- required ---
  describe('required', () => {
    it('boş input için hata döndürür', () => {
      const input = createInput({ value: '' });
      expect(Form.rules.required(input, form)).toBe('requiredDefault');
    });

    it('dolu input için null döndürür', () => {
      const input = createInput({ value: 'test' });
      expect(Form.rules.required(input, form)).toBeNull();
    });

    it('sadece boşluk içeren input için hata döndürür', () => {
      const input = createInput({ value: '   ' });
      expect(Form.rules.required(input, form)).toBe('requiredDefault');
    });

    it('boş select için requiredSelect döndürür', () => {
      const select = createSelect('');
      expect(Form.rules.required(select, form)).toBe('requiredSelect');
    });

    it('seçilmemiş radio için requiredRadio döndürür', () => {
      const radio = createInput({ type: 'radio', name: 'gender', value: 'male' });
      expect(Form.rules.required(radio, form)).toBe('requiredRadio');
    });

    it('seçili radio için null döndürür', () => {
      const radio = createInput({ type: 'radio', name: 'color', value: 'red' });
      radio.checked = true;
      expect(Form.rules.required(radio, form)).toBeNull();
    });

    it('seçilmemiş checkbox için requiredRadio döndürür', () => {
      const cb = createInput({ type: 'checkbox', name: 'terms', value: '1' });
      expect(Form.rules.required(cb, form)).toBe('requiredRadio');
    });
  });

  // --- required_with ---
  describe('required_with', () => {
    it('hiçbir tetikleyici alan dolu değilse null döndürür (boş olsa bile)', () => {
      createInput({ name: 'width', value: '' });
      createInput({ name: 'height', value: '' });
      const length = createInput({ name: 'length', value: '' });
      expect(Form.rules.required_with(length, form, 'length,width,height')).toBeNull();
    });

    it('bir kardeş alan doluyken boş input için requiredDefault döndürür', () => {
      createInput({ name: 'length', value: '20' });
      createInput({ name: 'height', value: '' });
      const width = createInput({ name: 'width', value: '' });
      expect(Form.rules.required_with(width, form, 'length,width,height')).toBe('requiredDefault');
    });

    it('bir kardeş alan doluyken dolu input için null döndürür', () => {
      createInput({ name: 'length', value: '20' });
      const width = createInput({ name: 'width', value: '30' });
      expect(Form.rules.required_with(width, form, 'length,width,height')).toBeNull();
    });

    it('tetiklenince boş select için requiredSelect döndürür', () => {
      createInput({ name: 'length', value: '20' });
      const unit = createSelect('');
      expect(Form.rules.required_with(unit, form, 'length,width,height')).toBe('requiredSelect');
    });

    it('alan adlarındaki boşlukları tolere eder', () => {
      createInput({ name: 'mass', value: '5' });
      const unit = createInput({ name: 'mass_unit', value: '' });
      expect(Form.rules.required_with(unit, form, ' mass ')).toBe('requiredDefault');
    });

    it('parametre boşsa null döndürür (tetikleyici yok)', () => {
      const input = createInput({ value: '' });
      expect(Form.rules.required_with(input, form, '')).toBeNull();
    });
  });

  // --- email ---
  describe('email', () => {
    it('geçerli e-posta için null döndürür', () => {
      const input = createInput({ value: 'user@example.com' });
      expect(Form.rules.email(input)).toBeNull();
    });

    it('geçersiz e-posta için hata döndürür', () => {
      const input = createInput({ value: 'not-an-email' });
      expect(Form.rules.email(input)).toBe('emailFormat');
    });

    it('@ eksik e-posta için hata döndürür', () => {
      const input = createInput({ value: 'user.example.com' });
      expect(Form.rules.email(input)).toBe('emailFormat');
    });

    it('boş değer için null döndürür (required ile kombine edilir)', () => {
      const input = createInput({ value: '' });
      expect(Form.rules.email(input)).toBeNull();
    });
  });

  // --- matches ---
  describe('matches', () => {
    it('eşleşen değerler için null döndürür', () => {
      createInput({ name: 'password', value: 'secret123' });
      const confirm = createInput({ value: 'secret123' });
      expect(Form.rules.matches(confirm, form, 'password')).toBeNull();
    });

    it('eşleşmeyen değerler için hata döndürür', () => {
      createInput({ name: 'password', value: 'secret123' });
      const confirm = createInput({ value: 'different' });
      expect(Form.rules.matches(confirm, form, 'password')).toBe('confirmMismatch');
    });

    it('boş değer için null döndürür', () => {
      createInput({ name: 'password', value: 'secret123' });
      const confirm = createInput({ value: '' });
      expect(Form.rules.matches(confirm, form, 'password')).toBeNull();
    });
  });

  // --- not_match ---
  describe('not_match', () => {
    it('farklı değerler için null döndürür', () => {
      createInput({ name: 'current', value: 'old_pass' });
      const newPass = createInput({ value: 'new_pass' });
      expect(Form.rules.not_match(newPass, form, 'current')).toBeNull();
    });

    it('aynı değerler için hata döndürür', () => {
      createInput({ name: 'current', value: 'same_pass' });
      const newPass = createInput({ value: 'same_pass' });
      expect(Form.rules.not_match(newPass, form, 'current')).toBe('currentSame');
    });
  });

  // --- min_length / max_length ---
  describe('min_length', () => {
    it('yeterli uzunlukta değer için null döndürür', () => {
      const input = createInput({ value: 'abcdef' });
      expect(Form.rules.min_length(input, form, '3')).toBeNull();
    });

    it('kısa değer için hata döndürür', () => {
      const input = createInput({ value: 'ab' });
      const result = Form.rules.min_length(input, form, '5');
      expect(result).toEqual({ key: 'minLength', params: { value: '5' } });
    });

    it('boş değer için null döndürür', () => {
      const input = createInput({ value: '' });
      expect(Form.rules.min_length(input, form, '3')).toBeNull();
    });
  });

  describe('max_length', () => {
    it('sınır içinde değer için null döndürür', () => {
      const input = createInput({ value: 'abc' });
      expect(Form.rules.max_length(input, form, '5')).toBeNull();
    });

    it('uzun değer için hata döndürür', () => {
      const input = createInput({ value: 'abcdefghij' });
      const result = Form.rules.max_length(input, form, '5');
      expect(result).toEqual({ key: 'maxLength', params: { value: '5' } });
    });
  });

  // --- min_value / max_value ---
  describe('min_value', () => {
    it('sınırdan büyük değer için null döndürür', () => {
      const input = createInput({ value: '100' });
      expect(Form.rules.min_value(input, form, '10')).toBeNull();
    });

    it('sınırdan küçük değer için hata döndürür', () => {
      const input = createInput({ value: '5' });
      const result = Form.rules.min_value(input, form, '10');
      expect(result).toEqual({ key: 'limitMin', params: { value: '10' } });
    });

    it('sınıra eşit değer için null döndürür', () => {
      const input = createInput({ value: '10' });
      expect(Form.rules.min_value(input, form, '10')).toBeNull();
    });

    it('boş değer için null döndürür', () => {
      const input = createInput({ value: '' });
      expect(Form.rules.min_value(input, form, '10')).toBeNull();
    });

    it('virgüllü sayıyı doğru parse eder', () => {
      // tr locale: virgül ONDALIK -> '1,500' = 1.5, yani 1000'in ALTINDA -> hata.
      // Eski davranış virgülü binlik sanıp 1500 okuyordu ve bu test onu kilitliyordu.
      Language.load({ decimalPoint: ',' });
      const input = createInput({ value: '1,500' });
      expect(Form.rules.min_value(input, form, '1')).toBeNull();
      expect(Form.rules.min_value(input, form, '1000')).toEqual({ key: 'limitMin', params: { value: '1000' } });
    });
  });

  // =====================================================================
  // parseDecimal — locale-aware ondalık okuma
  // =====================================================================
  describe('parseDecimal', () => {
    it('tr locale: ayraçları doğru çözer', () => {
      Language.load({ decimalPoint: ',' });

      expect(Form.parseDecimal('10,5')).toBe(10.5);
      expect(Form.parseDecimal('1.500')).toBe(1500);      // nokta binlik
      expect(Form.parseDecimal('1,500')).toBe(1.5);       // virgül ondalık
      expect(Form.parseDecimal('1.234,56')).toBe(1234.56);
      expect(Form.parseDecimal('1,234.56')).toBe(1234.56); // iki işaretçi -> sonuncusu ondalık
      expect(Form.parseDecimal('1 234,56')).toBe(1234.56); // SI boşluk gruplama
      expect(Form.parseDecimal('1.5')).toBe(1.5);          // tek ayraç + 1 hane -> ondalık
      expect(Form.parseDecimal('-2,5')).toBe(-2.5);
      expect(Form.parseDecimal('20')).toBe(20);
    });

    it('en locale: aynı girdi ters yorumlanır', () => {
      Language.load({ decimalPoint: '.' });

      expect(Form.parseDecimal('1.500')).toBe(1.5);        // nokta ondalık
      expect(Form.parseDecimal('1,500')).toBe(1500);       // virgül binlik
    });

    it('ayraçla BAŞLAYAN girdi belirsiz değildir', () => {
      // Gruplanmış sayının ilk grubu BOŞ olamaz: ".125" gruplama olsaydı "125" demek
      // olurdu. Baştaki sıfırla aynı kural; ikisi tek koşulda.
      Language.load({ decimalPoint: ',' });

      expect(Form.parseDecimal('.125')).toBe(0.125);
      expect(Form.parseDecimal('.500')).toBe(0.5);
      expect(Form.parseDecimal(',500')).toBe(0.5);
      expect(Form.parseDecimal('-.125')).toBe(-0.125);

      // İlk grup geçerliyse belirsiz dal korunur
      expect(Form.parseDecimal('1.500')).toBe(1500);
    });

    it('baştaki sıfır belirsizliği kaldırır', () => {
      // Gruplanmış bir sayının ilk grubu '0' ile başlamaz: "0.001" gruplama olsaydı
      // "0001" demek olurdu ve kimse 1'i böyle yazmaz. Bu dal olmadan tr locale
      // "0.001"i 1 okuyordu — bin kat, yüksek hassasiyetli para biriminde ölümcül.
      Language.load({ decimalPoint: ',' });

      expect(Form.parseDecimal('0.001')).toBe(0.001);
      expect(Form.parseDecimal('0.500')).toBe(0.5);
      expect(Form.parseDecimal('00.500')).toBe(0.5);
      expect(Form.parseDecimal('-0.001')).toBe(-0.001);

      // Baştaki sıfır YOKSA belirsiz dal korunur
      expect(Form.parseDecimal('1.500')).toBe(1500);
      expect(Form.parseDecimal('12.500')).toBe(12500);
      expect(Form.parseDecimal('999.500')).toBe(999500);
    });

    it('para sembolü süslemesi elenir (\\p{Sc} — PHP ile aynı sınıf)', () => {
      Language.load({ decimalPoint: ',' });

      // Elle yazılmış kod-noktası listesi 21 sembol eksikti; Unicode özelliğine geçildi.
      expect(Form.parseDecimal('$1,500.00')).toBe(1500);
      expect(Form.parseDecimal('₺1.500,50')).toBe(1500.5);
      expect(Form.parseDecimal('₴7,25')).toBe(7.25);    // eski listede vardı
      expect(Form.parseDecimal('₸9.75')).toBe(9.75);    // eski listede vardı
      expect(Form.parseDecimal('₲8,5')).toBe(8.5);      // eski listede YOKTU
      expect(Form.parseDecimal('﷼12,5')).toBe(12.5);    // eski listede YOKTU

      // Harf hâlâ elenmiyor — 'abc1,5' geçersiz kalmalı.
      expect(Form.parseDecimal('abc1,5')).toBeNull();
    });

    it('baştaki sıfırda ayraç bilinmese bile çözer', () => {
      // Belirsizlik olmadığı için locale'e hiç sorulmuyor -> null dönmemeli.
      Language.getAll().delete('decimalPoint');

      expect(Form.parseDecimal('0.001')).toBe(0.001);
      expect(Form.parseDecimal('1.500')).toBeNull();   // bu hâlâ belirsiz
    });

    it('çözülemeyen girdide null döner (tahmin etmez)', () => {
      Language.load({ decimalPoint: ',' });

      ['abc', '1,5,5', '1.5.5', '(2,5)', '5-', 'abc1,5', '', '   '].forEach((bad) => {
        expect(Form.parseDecimal(bad)).toBeNull();
      });
    });

    it('ayraç bilinmiyorsa BELİRSİZ girdide tahmin etmez', () => {
      // Locale dosyası dinamik import ile asenkron geliyor; henüz gelmediyse
      // "tek ayraç + tam 3 hane" kalıbı çözülemez -> null -> kural atlanır.
      // Sunucu zaten doğruluyor; yanlış sayı üretmektense kuralı atlamak güvenli.
      Language.getAll().delete('decimalPoint');

      expect(Form.parseDecimal('1.500')).toBeNull();
      // Belirsiz OLMAYAN girdiler ayraçsız çözülebiliyor:
      expect(Form.parseDecimal('1.234,56')).toBe(1234.56);
      expect(Form.parseDecimal('20')).toBe(20);
    });
  });

  describe('max_value', () => {
    it('sınırdan küçük değer için null döndürür', () => {
      const input = createInput({ value: '5' });
      expect(Form.rules.max_value(input, form, '100')).toBeNull();
    });

    it('sınırdan büyük değer için hata döndürür', () => {
      const input = createInput({ value: '200' });
      const result = Form.rules.max_value(input, form, '100');
      expect(result).toEqual({ key: 'limitMax', params: { value: '100' } });
    });
  });

  // --- less_than / greater_than ---
  describe('less_than', () => {
    it('küçük değer için null döndürür', () => {
      createInput({ name: 'max_price', value: '100' });
      const minInput = createInput({ value: '50' });
      expect(Form.rules.less_than(minInput, form, 'max_price')).toBeNull();
    });

    it('büyük değer için hata döndürür', () => {
      createInput({ name: 'max_price', value: '100' });
      const minInput = createInput({ value: '200' });
      const result = Form.rules.less_than(minInput, form, 'max_price');
      expect(result).toEqual({ key: 'minCompare', params: { value: '100' } });
    });

    it('hedef input yoksa null döndürür', () => {
      const input = createInput({ value: '50' });
      expect(Form.rules.less_than(input, form, 'nonexistent')).toBeNull();
    });
  });

  describe('greater_than', () => {
    it('büyük değer için null döndürür', () => {
      createInput({ name: 'min_price', value: '50' });
      const maxInput = createInput({ value: '100' });
      expect(Form.rules.greater_than(maxInput, form, 'min_price')).toBeNull();
    });

    it('küçük değer için hata döndürür', () => {
      createInput({ name: 'min_price', value: '100' });
      const maxInput = createInput({ value: '50' });
      const result = Form.rules.greater_than(maxInput, form, 'min_price');
      expect(result).toEqual({ key: 'maxCompare', params: { value: '100' } });
    });
  });

  // --- regex ---
  // Desen kural satırında DEĞİL, kendi özniteliğinde (`data-form-validate-regex`): kural satırı `|` ile bölünüyor ve desenin
  // kendi `|` karakteri ("ya da") satırı ortasından bölüyordu. Kural satırına yalnız `regex` yazılır.
  describe('regex', () => {
    it('eşleşen desen için null döndürür', () => {
      const input = createInput({ value: '12345', 'data-form-validate-regex': '^\\d+$' });
      expect(Form.rules.regex(input, form)).toBeNull();
    });

    it('eşleşmeyen desen için hata döndürür', () => {
      const input = createInput({ value: 'abc', 'data-form-validate-regex': '^\\d+$' });
      expect(Form.rules.regex(input, form)).toBe('regexMismatch');
    });

    it('boş değer için null döndürür', () => {
      const input = createInput({ value: '', 'data-form-validate-regex': '^\\d+$' });
      expect(Form.rules.regex(input, form)).toBeNull();
    });

    it('geçersiz desen için null döndürür (hata fırlatmaz)', () => {
      const input = createInput({ value: 'test', 'data-form-validate-regex': '[invalid' });
      expect(Form.rules.regex(input, form)).toBeNull();
    });

    it('desen özniteliği yoksa null döndürür (kural yok sayılır)', () => {
      const input = createInput({ value: 'test' });
      expect(Form.rules.regex(input, form)).toBeNull();
    });

    it('içinde `|` olan desen bölünmeden çalışır — gerçek validate() ile', () => {
      const desen = '^(GIR 0AA|[0-9]{5})$';
      const uyan = createInput({ value: 'GIR 0AA', 'data-form-validate': 'required|regex', 'data-form-validate-regex': desen });
      expect(Form.validate(uyan)).toBe(true);

      const uymayan = createInput({ value: 'ABC', 'data-form-validate': 'required|regex', 'data-form-validate-regex': desen });
      expect(Form.validate(uymayan)).toBe(false);
      expect(uymayan.classList.contains('is-error')).toBe(true);
    });

    it('`regex` kural satırında hangi konumda olursa olsun çalışır', () => {
      const basta = createInput({ value: 'ABC', 'data-form-validate': 'regex|required', 'data-form-validate-regex': '^[0-9]{5}$' });
      expect(Form.validate(basta)).toBe(false);
    });

    it('ihlal edilen kural değişince gösterilen mesaj da değişir (zorunlu → biçim)', () => {
      const input = createInput({ value: '', 'data-form-validate': 'required|regex', 'data-form-validate-regex': '^[0-9]{5}$' });
      Form.validate(input);
      const ilk = document.getElementById(input.getAttribute('data-form-validate-message-id')).textContent;

      input.value = '123';
      Form.validate(input);
      const mesajlar = form.querySelectorAll('.form-text-error');
      expect(mesajlar.length).toBe(1);
      expect(mesajlar[0].textContent).not.toBe(ilk);
    });

    it('hata mesajı dil dosyasından gelir (ham anahtar basılmaz)', () => {
      const input = createInput({ value: 'ABC', 'data-form-validate': 'regex', 'data-form-validate-regex': '^[0-9]{5}$' });
      Form.validate(input);
      const mesaj = document.getElementById(input.getAttribute('data-form-validate-message-id'));
      expect(mesaj.textContent).not.toBe('regexMismatch');
      expect(mesaj.textContent.length).toBeGreaterThan(10);
    });
  });
});
