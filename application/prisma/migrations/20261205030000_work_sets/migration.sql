INSERT INTO "PriceItem" (
    "id", "kind", "name", "slug", "description", "price", "category", "durationMinutes", "demoPrice"
) VALUES
    ('wheel-tire-inspection', 'WORK', 'Осмотр колёс и шин', 'osmotr-koles-i-shin', 'Проверяем давление, крепление колёс, шины и диски на повреждения.', 650, 'TIRES', 20, true),
    ('wheel-runout-check', 'WORK', 'Проверка биения колёс', 'proverka-bieniya-koles', 'Измеряем биение дисков и шин на балансировочном стенде.', 1000, 'TIRES', 30, true),
    ('steering-angles-check', 'WORK', 'Замер углов установки колёс', 'zamer-uglov-koles', 'Измеряем углы на стенде и объясняем, нужна ли регулировка.', 1600, 'TIRES', 30, true),
    ('brake-pad-inspection', 'WORK', 'Осмотр тормозных колодок', 'osmotr-tormoznyh-kolodok', 'Измеряем остаток фрикционных накладок и оцениваем равномерность износа.', 650, 'DIAGNOSTICS', 20, true),
    ('brake-disc-inspection', 'WORK', 'Проверка дисков и суппортов', 'proverka-diskov-i-supportov', 'Измеряем толщину тормозных дисков, проверяем направляющие и подвижность суппортов.', 950, 'DIAGNOSTICS', 25, true),
    ('obd-scan', 'WORK', 'Чтение ошибок двигателя', 'chtenie-oshibok-dvigatelya', 'Считываем коды и параметры блока управления, сохраняем результаты проверки.', 1300, 'DIAGNOSTICS', 25, true),
    ('engine-wiring-check', 'WORK', 'Проверка проводки двигателя', 'proverka-provodki-dvigatelya', 'Осматриваем доступные разъёмы и контакты датчиков, проверяем цепи по результатам сканирования.', 1100, 'DIAGNOSTICS', 35, true),
    ('battery-start-check', 'WORK', 'Проверка аккумулятора и стартера', 'proverka-akkumulyatora-i-startera', 'Измеряем состояние аккумулятора и просадку напряжения при запуске.', 900, 'DIAGNOSTICS', 25, true),
    ('detail-polish', 'WORK', 'Полировка кузова', 'polirovka-kuzova', 'Оцениваем лакокрасочное покрытие и убираем поверхностные следы, где позволяет состояние лака.', 6500, 'WASH', 180, true),
    ('detail-interior', 'WORK', 'Химчистка салона', 'himchistka-salona', 'Глубоко очищаем обивку, ковровое покрытие и пластиковые элементы салона.', 4200, 'WASH', 150, true)
ON CONFLICT DO NOTHING;
