export type PartPhotoReference = {
  label: string;
  file: string;
  title: string;
  author: string;
  source: string;
  license: string;
  licenseUrl: string;
};

// Licensed examples of component types. Exact product photographs use ShopPartPhoto.
export const referencePartPhotos: Readonly<Record<string, PartPhotoReference>> = {
  "ref-air-filter": {
    "label": "Воздушный фильтр двигателя",
    "file": "air-filter.jpg",
    "title": "Air filter for Toyota 1KR-FE.jpg",
    "author": "Ilya Plekhanov",
    "source": "https://commons.wikimedia.org/wiki/File:Air_filter_for_Toyota_1KR-FE.jpg",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "ref-axle-shaft": {
    "label": "Привод колеса",
    "file": "axle-shaft.jpg",
    "title": "CV joint half axle.jpg",
    "author": "BiH",
    "source": "https://commons.wikimedia.org/wiki/File:CV_joint_half_axle.jpg",
    "license": "Public domain",
    "licenseUrl": "https://creativecommons.org/publicdomain/mark/1.0/"
  },
  "ref-belt-tensioner": {
    "label": "Натяжитель приводного ремня",
    "file": "belt-tensioner.jpg",
    "title": "Belt tensioner (15973554259).jpg",
    "author": "dave_7 from Lethbridge, Canada",
    "source": "https://commons.wikimedia.org/wiki/File:Belt_tensioner_%2815973554259%29.jpg",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0/"
  },
  "ref-blade-fuse": {
    "label": "Ножевой предохранитель",
    "file": "blade-fuse.jpg",
    "title": "Car fuses.jpg",
    "author": "M.Minderhoud",
    "source": "https://commons.wikimedia.org/wiki/File:Car_fuses.jpg",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "ref-brake-caliper": {
    "label": "Тормозной суппорт",
    "file": "brake-caliper.jpg",
    "title": "Brake calipers.jpg",
    "author": "Alison Cassidy",
    "source": "https://commons.wikimedia.org/wiki/File:Brake_calipers.jpg",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "ref-brake-disc-car": {
    "label": "Тормозной диск",
    "file": "brake-disc-car.jpg",
    "title": "Disc brake worn-out rotor.jpg",
    "author": "Maly LOLek",
    "source": "https://commons.wikimedia.org/wiki/File:Disc_brake_worn-out_rotor.jpg",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "ref-brake-pads-car": {
    "label": "Тормозные колодки для дисков",
    "file": "brake-pads-car.jpg",
    "title": "Brakepad.jpg",
    "author": "Tokino",
    "source": "https://commons.wikimedia.org/wiki/File:Brakepad.jpg",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "ref-coolant-hose": {
    "label": "Шланг системы охлаждения",
    "file": "coolant-hose.jpg",
    "title": "Radiator Hose on Rusted Bed Springs (46017879962).jpg",
    "author": "Chris Hunkeler from Carlsbad, California, USA",
    "source": "https://commons.wikimedia.org/wiki/File:Radiator_Hose_on_Rusted_Bed_Springs_%2846017879962%29.jpg",
    "license": "CC BY-SA 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/2.0/"
  },
  "ref-cv-boot": {
    "label": "Пыльник ШРУСа",
    "file": "cv-boot.jpg",
    "title": "2008-04-23 Cracked CV boot.jpg",
    "author": "Ildar Sagdejev (Specious)",
    "source": "https://commons.wikimedia.org/wiki/File:2008-04-23_Cracked_CV_boot.jpg",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/"
  },
  "ref-cv-joint": {
    "label": "ШРУС",
    "file": "cv-joint.jpg",
    "title": "Gelenk-liegend.jpg",
    "author": "Nutzdatenbegleiter (talk)",
    "source": "https://commons.wikimedia.org/wiki/File:Gelenk-liegend.jpg",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "ref-drive-belt": {
    "label": "Поликлиновый приводной ремень",
    "file": "drive-belt.jpg",
    "title": "02014 pasek wieloklinowy micro-v PK.JPG",
    "author": "Silar",
    "source": "https://commons.wikimedia.org/wiki/File:02014_pasek_wieloklinowy_micro-v_PK.JPG",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/"
  },
  "ref-engine-gasket": {
    "label": "Прокладки двигателя и выпуска",
    "file": "engine-gasket.jpg",
    "title": "Engine Gasket board Toton 071022.jpg",
    "author": "kitmasterbloke",
    "source": "https://commons.wikimedia.org/wiki/File:Engine_Gasket_board_Toton_071022.jpg",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0/"
  },
  "ref-fuel-filter": {
    "label": "Топливный фильтр",
    "file": "fuel-filter.jpg",
    "title": "Dieselfilter PKW VAG.jpg",
    "author": "Johann H. Addicks",
    "source": "https://commons.wikimedia.org/wiki/File:Dieselfilter_PKW_VAG.jpg",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "ref-glow-plug": {
    "label": "Свеча накаливания",
    "file": "glow-plug.jpg",
    "title": "Glow plug.JPG",
    "author": "Donar Reiskoffer",
    "source": "https://commons.wikimedia.org/wiki/File:Glow_plug.JPG",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "ref-oil-filter": {
    "label": "Масляный фильтр в корпусе",
    "file": "oil-filter.jpg",
    "title": "Filtro olio avvitabile.JPG",
    "author": "Elwood",
    "source": "https://commons.wikimedia.org/wiki/File:Filtro_olio_avvitabile.JPG",
    "license": "Public domain",
    "licenseUrl": "https://creativecommons.org/publicdomain/mark/1.0/"
  },
  "ref-oil-seal-radial": {
    "label": "Радиальный сальник",
    "file": "oil-seal-radial.jpg",
    "title": "Gufero s prachovkou (001).jpg",
    "author": "Juandev",
    "source": "https://commons.wikimedia.org/wiki/File:Gufero_s_prachovkou_%28001%29.jpg",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "ref-oxygen-sensor": {
    "label": "Кислородный датчик",
    "file": "oxygen-sensor.jpg",
    "title": "New vs old oxygen sensors (4144783963).jpg",
    "author": "dave_7 from Lethbridge, Canada",
    "source": "https://commons.wikimedia.org/wiki/File:New_vs_old_oxygen_sensors_%284144783963%29.jpg",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0/"
  },
  "ref-piston-engine": {
    "label": "Поршень двигателя",
    "file": "piston-engine.jpg",
    "title": "3.5EcoboostPiston.jpg",
    "author": "Dana60Cummins",
    "source": "https://commons.wikimedia.org/wiki/File:3.5EcoboostPiston.jpg",
    "license": "Public domain",
    "licenseUrl": "https://creativecommons.org/publicdomain/mark/1.0/"
  },
  "ref-piston-rings": {
    "label": "Поршневые кольца",
    "file": "piston-rings.jpg",
    "title": "47mm piston rings.jpg",
    "author": "The original uploader was Kallemax at English Wikipedia.",
    "source": "https://commons.wikimedia.org/wiki/File:47mm_piston_rings.jpg",
    "license": "Public domain",
    "licenseUrl": "https://creativecommons.org/publicdomain/mark/1.0/"
  },
  "ref-rubber-ring": {
    "label": "Уплотнительное кольцо",
    "file": "rubber-ring.jpg",
    "title": "O-rings.jpg",
    "author": "Sonett72 at English Wikipedia",
    "source": "https://commons.wikimedia.org/wiki/File:O-rings.jpg",
    "license": "Public domain",
    "licenseUrl": "https://creativecommons.org/publicdomain/mark/1.0/"
  },
  "ref-shock-absorber": {
    "label": "Амортизатор подвески",
    "file": "shock-absorber.jpg",
    "title": "NISSAN FUGA Y50 front shock absorber.jpg",
    "author": "TTTNIS",
    "source": "https://commons.wikimedia.org/wiki/File:NISSAN_FUGA_Y50_front_shock_absorber.jpg",
    "license": "Public domain",
    "licenseUrl": "https://creativecommons.org/publicdomain/mark/1.0/"
  },
  "ref-spark-plug": {
    "label": "Свеча зажигания",
    "file": "spark-plug.jpg",
    "title": "Spark plug 2.jpg",
    "author": "ProjectManhattan",
    "source": "https://commons.wikimedia.org/wiki/File:Spark_plug_2.jpg",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "ref-wheel-bolt": {
    "label": "Стальной болт с шестигранной головкой",
    "file": "wheel-bolt.jpg",
    "title": "1990s BUFO M12 110 hex head bolt by Bulten AB Hallstahammar Sweden view 1.jpg",
    "author": "R. Henrik Nilsson",
    "source": "https://commons.wikimedia.org/wiki/File:1990s_BUFO_M12_110_hex_head_bolt_by_Bulten_AB_Hallstahammar_Sweden_view_1.jpg",
    "license": "CC BY 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/4.0/"
  },
  "ref-wheel-nut": {
    "label": "Колёсная гайка",
    "file": "wheel-nut.jpg",
    "title": "AJ2 Wheel Nut on Car.jpg",
    "author": "12600126xy",
    "source": "https://commons.wikimedia.org/wiki/File:AJ2_Wheel_Nut_on_Car.jpg",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/"
  },
  "ref-wiper-blade": {
    "label": "Щётка стеклоочистителя",
    "file": "wiper-blade.jpg",
    "title": "Used Michelin 8019 windshield wiper blade tip.jpg",
    "author": "Jacek Rużyczka",
    "source": "https://commons.wikimedia.org/wiki/File:Used_Michelin_8019_windshield_wiper_blade_tip.jpg",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/"
  }
};

export const referencePartPhotoLabels = Object.fromEntries(
  Object.entries(referencePartPhotos).map(([key, photo]) => [key, photo.label])
);
