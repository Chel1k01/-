BEGIN;

ALTER TABLE "ServiceReview"
    ADD COLUMN "sampleKey" TEXT,
    ADD COLUMN "samplePhoto" TEXT,
    ADD CONSTRAINT "ServiceReview_sample_photo" CHECK ("samplePhoto" IS NULL OR (
        "sampleKey" IS NOT NULL AND "photoMime" IS NULL AND
        "samplePhoto" IN ('detail-polish.webp', 'detail-interior.webp', 'detail-body.webp')
    ));
CREATE UNIQUE INDEX "ServiceReview_sampleKey_key" ON "ServiceReview"("sampleKey");

CREATE TABLE "ServiceReviewComment" (
    "id" SERIAL NOT NULL,
    "reviewId" INTEGER NOT NULL,
    "authorId" INTEGER,
    "authorName" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ServiceReviewComment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ServiceReviewComment_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "ServiceReview"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ServiceReviewComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "ServiceReviewComment_reviewId_id_idx" ON "ServiceReviewComment"("reviewId", "id");
CREATE INDEX "ServiceReviewComment_authorId_idx" ON "ServiceReviewComment"("authorId");

INSERT INTO "Account" ("email", "name", "password", "role", "roles", "active")
VALUES ('training-reviews@autocontour.invalid', 'Учебные отзывы',
    '72bd8f28eab440c8b41bb8eac6ac1723:' || repeat('0', 128), 'CLIENT', ARRAY['CLIENT']::"Role"[], FALSE)
ON CONFLICT ("email") DO NOTHING;

WITH examples(idx, author, service_id, service_name, rating, text, photo) AS (
    VALUES
    (1, 'Марина', 'detail-polish', 'Детейлинг кузова', 5, 'На сером Stinger были круговые риски от старых моек. После полировки цвет снова выглядит ровным даже под лампами.', 'detail-polish.webp'),
    (2, 'Андрей', 'chassis-diagnostics', 'Диагностика ходовой', 5, 'На мелких ямах спереди постукивало. Приёмщик показал люфт на подъёмнике и объяснил, с какой детали начать.', NULL),
    (3, 'Ирина', 'oil-change', 'Замена масла', 5, 'Приехала на Sorento к открытию. Проверили масло по допуску, показали снятый фильтр, старую канистру отдали.', NULL),
    (4, 'Олег', 'detail-interior', 'Уборка салона', 5, 'Детское кресло оставило пятно на заднем сиденье. После чистки обивка высохла равномерно и в салоне не пахло отдушкой.', 'detail-interior.webp'),
    (5, 'Светлана', 'tires', 'Шиномонтаж', 4, 'Колёса переставили и выставили давление. Пришлось немного подождать пост, хотя записывалась на точное время.', NULL),
    (6, 'Павел', 'brake-pad-replacement', 'Замена колодок', 5, 'Скрип был только на прогретых тормозах. Состояние дисков показали до ремонта, хватило заменённых колодок.', NULL),
    (7, 'Нина', 'diagnostic', 'Диагностика двигателя', 5, 'На приборке периодически загорался индикатор. После проверки объяснили, какой датчик проверить первым и что записать, если ошибка вернётся.', NULL),
    (8, 'Виктор', 'body', 'Кузовной ремонт', 5, 'На крыле была вмятина у арки. После ремонта цвет проверили на улице, границу перехода я не увидел.', 'detail-body.webp'),
    (9, 'Алина', 'wash', 'Мойка кузова', 5, 'Отмыли дорожный налёт вокруг ручек и следы насекомых на бампере. Уплотнители вытерли, двери зимой открылись без проблем.', NULL),
    (10, 'Роман', 'maintenance', 'Техническое обслуживание', 4, 'Перечень работ согласовали заранее. Заказ-наряд прислали только после моего сообщения, хотелось получить его сразу.', NULL),
    (11, 'Дмитрий', 'detail-polish', 'Полировка кузова', 5, 'На капоте мешали неглубокие следы от щётки. Смогли убрать их, а скол показали отдельно до начала работ.', 'detail-polish.webp'),
    (12, 'Елена', 'air-filter-replacement', 'Замена воздушного фильтра', 5, 'На Rio запах дороги почти не уходил после проветривания. Объяснили разницу между воздушным и салонным фильтром и показали оба.', NULL),
    (13, 'Сергей', 'diagnostic', 'Диагностика тормозов', 5, 'Приехал с вибрацией на педали. Проверили диски, показали результат измерения и дали время обдумать ремонт.', NULL),
    (14, 'Татьяна', 'chassis-diagnostics', 'Диагностика подвески', 5, 'После удара колесом машину тянуло в сторону. Осмотрели подвеску и шину, причину записали в заказ-наряде понятным языком.', NULL),
    (15, 'Игорь', 'repair', 'Ремонт кондиционера', 4, 'Нашли утечку и восстановили охлаждение. Деталь пришла на следующий день, поэтому забрал машину позже, чем рассчитывал.', NULL),
    (16, 'Екатерина', 'detail-interior', 'Уборка салона', 5, 'После перевозки собаки осталось много шерсти в багажнике. Вычистили стыки под ковриком, где пылесосом дома было не достать.', 'detail-interior.webp'),
    (17, 'Алексей', 'spark-plug-replacement', 'Замена свечей', 5, 'На холодную двигатель подёргивался. Показали состояние старых свечей и после замены дали спокойно проверить запуск.', NULL),
    (18, 'Максим', 'diagnostic', 'Диагностика электрики', 5, 'У Sportage после стоянки садился аккумулятор. Замерили ток покоя и нашли устройство, которое оставалось включённым.', NULL),
    (19, 'Оксана', 'oil-change', 'Замена масла', 5, 'Оставила ключи утром, забрала машину в обед. В смете отдельно были масло, фильтр и работа.', NULL),
    (20, 'Антон', 'body', 'Кузовной ремонт', 4, 'Убрали потёртость на бампере. С результатом всё хорошо, хотелось бы заранее знать, во сколько можно подъехать за машиной.', 'detail-body.webp'),
    (21, 'Юлия', 'wash', 'Мойка кузова', 5, 'На белом Ceed сразу заметны разводы после сушки. Здесь протёрли зеркала и кромки дверей, дома ничего домывать не пришлось.', NULL),
    (22, 'Денис', 'tires', 'Шиномонтаж', 5, 'После переобувки руль не дрожит на трассе. Дали колпачок на ниппель взамен потерянного и подписали пакеты с колёсами.', NULL),
    (23, 'Вероника', 'chassis-diagnostics', 'Диагностика ходовой', 5, 'Глухой стук появлялся только с пассажирами. Проехались с мастером по неровностям, чтобы проверить именно этот звук.', NULL),
    (24, 'Глеб', 'maintenance', 'Техническое обслуживание', 5, 'В одном визите проверили жидкости, ремни и тормоза. Список рекомендаций разделили по срочности, так удобнее планировать расходы.', NULL),
    (25, 'Лидия', 'brake-pad-replacement', 'Замена колодок', 4, 'Колодки больше не свистят. Пока ждала согласования деталей, пришлось самой уточнять, на каком этапе машина.', NULL),
    (26, 'Артём', 'detail-polish', 'Детейлинг кузова', 5, 'Чёрные стойки дверей быстро царапаются. После полировки посмотрел под разными углами, блеск одинаковый на всех четырёх стойках.', 'detail-polish.webp'),
    (27, 'Ольга', 'repair', 'Ремонт кондиционера', 5, 'Одна сторона салона охлаждалась хуже другой. После работ проверили обе стороны при мне и показали температуру.', NULL),
    (28, 'Николай', 'diagnostic', 'Диагностика двигателя', 5, 'При разгоне коробка дёргалась. Сначала уточнили, когда это появляется, потом проверили параметры в поездке.', NULL),
    (29, 'Диана', 'detail-interior', 'Уборка салона', 5, 'Убрали пятно с подлокотника и высушили салон. Фактура ткани сохранилась, светлых разводов нет.', 'detail-interior.webp'),
    (30, 'Борис', 'air-filter-replacement', 'Замена воздушного фильтра', 4, 'Фильтр поменяли быстро и показали старый. Дольше искали необходимую позицию в поставке для моего года выпуска.', NULL),
    (31, 'Ксения', 'body', 'Кузовной ремонт', 5, 'После парковочного удара зазор у фонаря стал неровным. Забрала машину с ровной кромкой и рабочими датчиками парковки.', 'detail-body.webp'),
    (32, 'Матвей', 'diagnostic', 'Диагностика тормозов', 5, 'После долгого простоя хотелось проверить безопасность перед поездкой. Проверили колодки и тормозную жидкость, результаты объяснили на месте.', NULL),
    (33, 'Лариса', 'wash', 'Мойка кузова', 5, 'Отмыли пороги и арки после поездки за город. Попросила аккуратно с наклейкой на стекле, её сохранили.', NULL),
    (34, 'Руслан', 'diagnostic', 'Диагностика электрики', 5, 'Задний парктроник то работал, то выдавал ошибку. Нашли повреждение проводки и показали разъём до сборки.', NULL),
    (35, 'Валерия', 'detail-polish', 'Полировка кузова', 4, 'Мелкая паутинка стала заметно меньше. По телефону ожидала закончить к обеду, машину вернули ближе к вечеру.', 'detail-polish.webp')
)
INSERT INTO "ServiceReview" ("authorId", "authorName", "serviceId", "serviceName", "rating", "text", "sampleKey", "samplePhoto", "status", "createdAt")
SELECT account."id", examples.author, COALESCE(service."id", base."id"), examples.service_name, examples.rating, examples.text,
    'training-review-' || examples.idx, examples.photo, 'PUBLISHED',
    TIMESTAMP '2026-10-27 10:00:00' + ((examples.idx - 1) * 39 / 34) * INTERVAL '1 day' +
    ((examples.idx * 71) % 395) * INTERVAL '1 minute'
FROM examples
JOIN "Account" AS account ON account."email" = 'training-reviews@autocontour.invalid' AND NOT account."active"
    AND account."roles" = ARRAY['CLIENT']::"Role"[] AND account."password" = '72bd8f28eab440c8b41bb8eac6ac1723:' || repeat('0', 128)
CROSS JOIN "PriceItem" AS base
LEFT JOIN "PriceItem" AS service ON service."id" = examples.service_id
WHERE base."id" = 'maintenance'
ORDER BY examples.idx
ON CONFLICT ("sampleKey") DO NOTHING;

COMMIT;
