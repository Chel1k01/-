import { Link } from "react-router-dom";

export function BookingConditions() {
  return <section className="page info public-information" aria-labelledby="booking-conditions-title">
    <h1 id="booking-conditions-title">Условия записи</h1>
    <section aria-labelledby="booking-confirmation-title">
      <h2 id="booking-confirmation-title">Как подтвердить визит</h2>
      <p>В форме <Link to="/zapis/">онлайн-записи</Link> выберите услугу, дату и свободное время. После отправки заявка появится в разделе <Link to="/kabinet/">«Мои заявки»</Link>. Приёмщик подтвердит визит. Дата и время указаны по Москве.</p>
    </section>
    <section aria-labelledby="booking-cost-title">
      <h2 id="booking-cost-title">Смета и оплата</h2>
      <p>В <Link to="/uslugi/">прайсе</Link> указана начальная стоимость услуг. По результатам осмотра приёмщик составит смету. В личном кабинете можно согласовать или отклонить каждую позицию. Согласованные работы и запчасти войдут в заказ-наряд.</p>
      <p>После выполнения работ оплату фиксирует приёмщик. Оплатить можно на месте наличными или картой через терминал.</p>
    </section>
    <section aria-labelledby="booking-changes-title">
      <h2 id="booking-changes-title">Перенос и отмена</h2>
      <p>Откройте нужную запись в разделе <Link to="/kabinet/">«Мои заявки»</Link>. Если перенос доступен, выберите новое свободное время и укажите причину. Для отмены также понадобится причина.</p>
      <p><Link to="/#grafik-raboty">График работы</Link> указан в подвале сайта.</p>
    </section>
  </section>;
}

export function PrivacyInformation() {
  return <section className="page info public-information" aria-labelledby="privacy-information-title">
    <h1 id="privacy-information-title">Как используются данные</h1>
    <section aria-labelledby="privacy-records-title">
      <h2 id="privacy-records-title">Запись и личный кабинет</h2>
      <p>При записи сохраняются имя, телефон, сведения об автомобиле, выбранные услуги и время визита. При регистрации в личном кабинете сохраняется электронная почта. В системе также хранятся карточки автомобилей, история заявок, сметы, сообщения, фотографии и отзывы о визитах.</p>
      <p>Эти сведения нужны для записи на обслуживание, согласования работ, подготовки заказ-наряда и просмотра истории визитов.</p>
      <p>Из формы в FAQ сотрудники получают имя, телефон и вопрос, чтобы связаться по указанному номеру. После публикации отзыва на сайте видны указанное имя, услуга, оценка, текст и приложенное фото.</p>
    </section>
    <section aria-labelledby="privacy-access-title">
      <h2 id="privacy-access-title">Доступ к сведениям</h2>
      <p>Клиент видит свои записи и автомобили. Сотрудники получают доступ по рабочей роли. Приёмщик ведёт заявки, механик видит назначенные ему работы, администратор управляет сервисом.</p>
      <p>Данные личного кабинета связаны с учётной записью. Для входа и доступа к гостевым заявкам сайт использует cookies. Гостевые заявки отображаются в браузере, в котором их создали.</p>
    </section>
    <section aria-labelledby="privacy-demo-title">
      <h2 id="privacy-demo-title">Демонстрационная версия</h2>
      <p>«АвтоКонтур» разработан как курсовой проект. Для проверки записи и личного кабинета используйте вымышленные контакты и данные автомобиля. Сведения о сервисе находятся в <Link to="/#kontakty">подвале сайта</Link>.</p>
    </section>
  </section>;
}
