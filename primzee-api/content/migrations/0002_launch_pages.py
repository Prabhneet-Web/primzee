"""The help and legal pages PRIMZEE launched with (draft copy pending legal review), now editable in the admin."""

from django.db import migrations

PAGES = [{'slug': 'help',
  'title': 'Help and FAQ',
  'title_ar': 'المساعدة والأسئلة الشائعة',
  'footer_group': 'help',
  'sort_order': 0,
  'show_draft_notice': True,
  'sections': [{'heading': 'Do I need a prescription for coloured lenses?',
                'heading_ar': 'هل أحتاج وصفة طبية للعدسات الملوّنة؟',
                'body': 'Coloured lenses are medical devices, even without power. We recommend an eye examination '
                        'before first wear, and choosing the power your eye-care professional advises. 0.00 means no '
                        'vision correction.',
                'body_ar': 'العدسات الملوّنة أجهزة طبية حتى بدون قوة. ننصح بفحص العين قبل الاستخدام الأول، واختيار '
                           'القوة التي ينصح بها أخصائي العيون. 0.00 تعني بدون تصحيح للنظر.',
                'anchor': ''},
               {'heading': 'How do I choose my power?',
                'heading_ar': 'كيف أختار القوة؟',
                'body': 'Use the SPH value on your prescription for each eye. If your eyes differ, choose “Different '
                        'per eye” on the product page.',
                'body_ar': 'استخدمي قيمة SPH في وصفتك لكل عين. إذا اختلفت عيناك، اختاري «قوة مختلفة لكل عين» في صفحة '
                           'المنتج.',
                'anchor': ''},
               {'heading': 'How long can I wear them?',
                'heading_ar': 'كم مدة الاستخدام؟',
                'body': 'Daily lenses are worn for one day and thrown away. Monthly lenses can be worn for up to 30 '
                        'days from opening, cleaned and stored in fresh solution every night.',
                'body_ar': 'تُستخدم العدسات اليومية ليوم واحد ثم تُرمى. أما الشهرية فتُستخدم حتى 30 يوماً من فتحها، '
                           'مع تنظيفها وحفظها في محلول جديد كل ليلة.',
                'anchor': ''},
               {'heading': 'How long does delivery take?',
                'heading_ar': 'كم يستغرق التوصيل؟',
                'body': 'Standard delivery takes 3 to 5 working days and is complimentary. Express arrives the next '
                        'working day. Same-day delivery in Doha is available for orders placed before the daily '
                        'cutoff.',
                'body_ar': 'التوصيل العادي من 3 إلى 5 أيام عمل ومجاني. السريع يصل في يوم العمل التالي. ويتوفر '
                           'التوصيل في نفس اليوم داخل الدوحة للطلبات قبل الموعد اليومي.',
                'anchor': ''},
               {'heading': 'Can I pay on delivery?',
                'heading_ar': 'هل يمكنني الدفع عند الاستلام؟',
                'body': 'Yes, after verifying your mobile number by WhatsApp, for orders under the cash-on-delivery '
                        'limit.',
                'body_ar': 'نعم، بعد التحقّق من رقم جوالك عبر واتساب، للطلبات ضمن حد الدفع عند الاستلام.',
                'anchor': ''},
               {'heading': 'Can I return lenses?',
                'heading_ar': 'هل يمكن إرجاع العدسات؟',
                'body': 'Unopened, sealed boxes can be returned within the return window. For hygiene, opened lenses '
                        "can't be returned.",
                'body_ar': 'يمكن إرجاع العلب غير المفتوحة والمختومة خلال فترة الإرجاع. لأسباب صحية لا يمكن إرجاع '
                           'العدسات المفتوحة.',
                'anchor': ''}]},
 {'slug': 'lens-care',
  'title': 'Lens care',
  'title_ar': 'العناية بالعدسات',
  'footer_group': 'help',
  'sort_order': 1,
  'show_draft_notice': True,
  'sections': [{'heading': 'Before you start',
                'heading_ar': 'قبل البدء',
                'body': "Wash and dry your hands. Check the lens for tears and that it isn't inside out: the edge "
                        'should form a bowl, not a lip.',
                'body_ar': 'اغسلي يديك وجففيهما. تأكدي من سلامة العدسة وأنها ليست مقلوبة: يجب أن تشكل حافتها وعاءً '
                           'لا شفة.',
                'anchor': ''},
               {'heading': 'Putting lenses in',
                'heading_ar': 'وضع العدسات',
                'body': 'Hold your lower lid down, look up and place the lens on the white of your eye. Blink gently '
                        'to centre it.',
                'body_ar': 'اسحبي الجفن السفلي، وانظري للأعلى وضعي العدسة على بياض العين. ارمشي بلطف لتستقر في '
                           'المنتصف.',
                'anchor': ''},
               {'heading': 'Taking lenses out',
                'heading_ar': 'إزالة العدسات',
                'body': 'Look up, slide the lens down to the white of your eye and pinch it out gently.',
                'body_ar': 'انظري للأعلى، واسحبي العدسة إلى بياض العين ثم التقطيها بلطف.',
                'anchor': ''},
               {'heading': 'Monthly lens care',
                'heading_ar': 'العناية بالعدسات الشهرية',
                'body': 'Rub, rinse and store lenses in fresh multipurpose solution every night. Never use water. '
                        'Replace the case every month.',
                'body_ar': 'افركي العدسات واشطفيها واحفظيها في محلول متعدد الأغراض جديد كل ليلة. لا تستخدمي الماء '
                           'أبداً. استبدلي العلبة كل شهر.',
                'anchor': ''},
               {'heading': 'When to stop',
                'heading_ar': 'متى تتوقفين',
                'body': 'Never sleep, swim or shower in lenses. Remove them and see an eye-care professional if your '
                        'eyes are red, sore or your vision changes.',
                'body_ar': 'لا تنامي أو تسبحي أو تستحمي بالعدسات. انزعيها وراجعي أخصائي العيون إذا احمرّت عيناك أو '
                           'آلمتك أو تغيّر نظرك.',
                'anchor': ''}]},
 {'slug': 'delivery',
  'title': 'Delivery',
  'title_ar': 'التوصيل',
  'footer_group': 'help',
  'sort_order': 2,
  'show_draft_notice': True,
  'sections': [{'heading': 'Where we deliver',
                'heading_ar': 'أين نوصّل',
                'body': 'Across Qatar. Add your zone, street and building numbers so the courier finds you first '
                        'time.',
                'body_ar': 'إلى جميع أنحاء قطر. أضيفي أرقام المنطقة والشارع والمبنى ليصل المندوب من المرة الأولى.',
                'anchor': ''},
               {'heading': 'Options',
                'heading_ar': 'الخيارات',
                'body': 'Standard (3 to 5 working days, complimentary), Express (next working day) and same-day '
                        'delivery in Doha before the daily cutoff.',
                'body_ar': 'عادي (من 3 إلى 5 أيام عمل، مجاني)، سريع (يوم العمل التالي)، والتوصيل في نفس اليوم داخل '
                           'الدوحة قبل الموعد اليومي.',
                'anchor': ''},
               {'heading': 'Tracking',
                'heading_ar': 'التتبّع',
                'body': "You'll get updates as your order is packed, shipped and delivered. Track any order from "
                        'your account or with your order number and phone.',
                'body_ar': 'تصلك التحديثات عند تغليف طلبك وشحنه وتوصيله. تتبّعي أي طلب من حسابك أو برقم الطلب '
                           'والجوال.',
                'anchor': ''}]},
 {'slug': 'returns',
  'title': 'Returns and exchanges',
  'title_ar': 'الإرجاع والاستبدال',
  'footer_group': 'help',
  'sort_order': 3,
  'show_draft_notice': True,
  'sections': [{'heading': 'What can be returned',
                'heading_ar': 'ما يمكن إرجاعه',
                'body': 'Unopened, sealed boxes in their original condition, within the return window after '
                        "delivery. For hygiene, opened lenses can't be returned.",
                'body_ar': 'العلب غير المفتوحة والمختومة بحالتها الأصلية، خلال فترة الإرجاع بعد التوصيل. لأسباب صحية '
                           'لا يمكن إرجاع العدسات المفتوحة.',
                'anchor': ''},
               {'heading': 'How to return',
                'heading_ar': 'طريقة الإرجاع',
                'body': 'Open the order in your account (or track it with your order number) and choose “Request a '
                        "return”. We'll arrange collection.",
                'body_ar': 'افتحي الطلب في حسابك (أو تتبّعيه برقم الطلب) واختاري «طلب إرجاع». سنرتّب الاستلام.',
                'anchor': ''},
               {'heading': 'Refunds',
                'heading_ar': 'استرداد المبلغ',
                'body': 'Once we receive and check the boxes, we refund the original payment method. '
                        'Cash-on-delivery orders are refunded by bank transfer.',
                'body_ar': 'بعد استلام العلب وفحصها، نعيد المبلغ إلى وسيلة الدفع الأصلية. وتُستردّ طلبات الدفع عند '
                           'الاستلام بتحويل بنكي.',
                'anchor': ''},
               {'heading': 'Damaged or wrong items',
                'heading_ar': 'منتج تالف أو خاطئ',
                'body': "Contact us within 48 hours of delivery with a photo and we'll put it right.",
                'body_ar': 'تواصلي معنا خلال 48 ساعة من التوصيل مع صورة وسنعالج الأمر.',
                'anchor': ''}]},
 {'slug': 'terms',
  'title': 'Terms and conditions',
  'title_ar': 'الشروط والأحكام',
  'footer_group': 'legal',
  'sort_order': 4,
  'show_draft_notice': True,
  'sections': [{'heading': 'About these terms',
                'heading_ar': 'حول هذه الشروط',
                'body': 'These terms apply to purchases from PRIMZEE in Qatar. By placing an order you accept them.',
                'body_ar': 'تنطبق هذه الشروط على المشتريات من PRIMZEE في قطر. بإتمام الطلب فإنك توافقين عليها.',
                'anchor': ''},
               {'heading': 'Orders and prices',
                'heading_ar': 'الطلبات والأسعار',
                'body': 'Prices are in Qatari riyals and include any applicable charges shown at checkout. An order '
                        'is confirmed when payment is received, or when a cash-on-delivery order is accepted.',
                'body_ar': 'الأسعار بالريال القطري وتشمل أي رسوم موضحة عند الدفع. يُؤكَّد الطلب عند استلام الدفع، أو '
                           'عند قبول طلب الدفع عند الاستلام.',
                'anchor': ''},
               {'heading': 'Medical devices',
                'heading_ar': 'أجهزة طبية',
                'body': 'Contact lenses are medical devices. You confirm that the powers you choose were advised by '
                        'an eye-care professional and that you will follow wear and care instructions.',
                'body_ar': 'العدسات اللاصقة أجهزة طبية. تؤكدين أن القوى التي تختارينها نصح بها أخصائي العيون، وأنك '
                           'ستتبعين إرشادات الاستخدام والعناية.',
                'anchor': ''},
               {'heading': 'Complaints',
                'heading_ar': 'الشكاوى',
                'body': 'Use the contact page for any complaint. We acknowledge within one working day.',
                'body_ar': 'استخدمي صفحة التواصل لأي شكوى. نؤكد الاستلام خلال يوم عمل واحد.',
                'anchor': ''}]},
 {'slug': 'privacy',
  'title': 'Privacy policy',
  'title_ar': 'سياسة الخصوصية',
  'footer_group': 'legal',
  'sort_order': 5,
  'show_draft_notice': True,
  'sections': [{'heading': 'What we collect',
                'heading_ar': 'ما نجمعه',
                'body': 'Your name, contact details, delivery address and order history, to deliver your orders and '
                        'support you. The try-on processes your camera only on your device; no images are sent to '
                        'us.',
                'body_ar': 'اسمك وبيانات التواصل وعنوان التوصيل وسجل الطلبات، لتوصيل طلباتك ودعمك. تعالج تجربة '
                           'العدسات الكاميرا على جهازك فقط؛ ولا تُرسل إلينا أي صور.',
                'anchor': ''},
               {'heading': 'Your choices',
                'heading_ar': 'اختياراتك',
                'body': 'Marketing messages and analytics or marketing cookies are used only with your consent, '
                        'which you can withdraw at any time.',
                'body_ar': 'تُستخدم الرسائل التسويقية وملفات التحليلات والتسويق بموافقتك فقط، ويمكنك سحبها في أي '
                           'وقت.',
                'anchor': ''},
               {'heading': 'Your rights',
                'heading_ar': 'حقوقك',
                'body': "Under Qatar's Personal Data Privacy Protection Law you can access, correct or erase your "
                        'data. Download or delete it from your account, or contact us.',
                'body_ar': 'بموجب قانون حماية خصوصية البيانات الشخصية في قطر يمكنك الوصول إلى بياناتك أو تصحيحها أو '
                           'محوها. نزّليها أو احذفيها من حسابك، أو تواصلي معنا.',
                'anchor': ''},
               {'heading': 'Cookies',
                'heading_ar': 'ملفات تعريف الارتباط',
                'body': 'Necessary cookies keep you signed in and remember your bag. Analytics and marketing cookies '
                        'are optional: change your choice with Cookie settings.',
                'body_ar': 'تحافظ الملفات الضرورية على تسجيل دخولك وتذكّر حقيبتك. ملفات التحليلات والتسويق اختيارية: '
                           'غيّري اختيارك من إعدادات ملفات تعريف الارتباط.',
                'anchor': 'cookies'}]}]


def create(apps, schema_editor):
    Page = apps.get_model("content", "Page")
    for page in PAGES:
        Page.objects.update_or_create(slug=page["slug"], defaults=page)


class Migration(migrations.Migration):
    dependencies = [("content", "0001_initial")]
    operations = [migrations.RunPython(create, migrations.RunPython.noop)]
