// Smart Restaurant Ops — قوائم مراجعة وتدقيق ونظام الهاسب (HACCP) الشاملة
import React, { useMemo, useState } from 'react'
import { qualityPrintExcelEngine } from './qualityPrintExcelEngine'

const HACCP_SECTIONS = [
  {
    id: 'steward',
    group: 'الأقسام التشغيلية الأساسية',
    title: '1. قسم النظافة والغسيل (الستيورد - Stewarding)',
    ccps: [
      'CCP 1 (تركيز المطهر ودرجة الحرارة): غسالة الأطباق (الغسيل 60–65°م، الشطف والتطهير 80–82°م) أو تركيز الكلور (50–100 ppm)؛ إن لم تصل الحدود يُعاد الغسل فورًا.',
    ],
    items: [
      'غسيل وتطهير جميع الأواني والمعدات وتركها لتجف في الهواء (Air Dry) دون استخدام فوط.',
      'مراجعة حرارة غسالة الأطباق أو تركيز المطهرات الكيميائية باستخدام أشرطة الاختبار.',
      'التأكد من وجود صحائف بيانات سلامة المواد (MSDS) والتزام العمال بارتداء أدوات الحماية الشخصية (PPE).',
      'تفريغ سلات المهملات وغسيل وتطهير الحاويات بشكل دوري.',
    ],
  },
  {
    id: 'kitchen',
    group: 'الأقسام التشغيلية الأساسية',
    title: '2. المطبخ والشيفات (Kitchen & Chefs)',
    ccps: [
      'CCP 1 (استلام المواد الخام): رفض التسليمات إذا كانت المبردات أعلى من 5°م أو المجمدات أعلى من -18°م أو وجود تلف بالعبوات.',
      'CCP 2 (الطهي والتسخين): الدواجن 74°م لمدة 15 ثانية على الأقل، اللحوم المفرومة 68°م، والأعضاء والأسماك 63°م.',
      'CCP 3 (التبريد السريع - Cooling): خفض الحرارة من 60°م إلى 21°م خلال ساعتين، ثم من 21°م إلى 5°م خلال 4 ساعات إضافية.',
      'CCP 4 (إعادة التسخين - Reheating): الوصول إلى 74°م خلال ساعتين كحد أقصى قبل التقديم.',
    ],
    items: [
      'النظافة الشخصية: زي نظيف بالكامل، تغطية الشعر، قص الأظافر، وغسل الأيدي كل 20 دقيقة أو عند تغيير المهام.',
      'الفصل وعدم التلوث التبادلي: ألواح تقطيع ملونة (أحمر للحوم النيئة، أصفر للدواجن، أزرق للأسماك، أخضر للفرش والتقطيع الجاهز).',
      'تخزين اللحوم النيئة في الرفوف السفلية والأطعمة المطهية في الرفوف العلوية.',
      'إذابة التجميد داخل الثلاجة (تحت 5°م) أو تحت ماء جاري بارد، ويُمنع ترك اللحوم في حرارة الغرفة.',
    ],
  },
  {
    id: 'barista',
    group: 'الأقسام التشغيلية الأساسية',
    title: '3. الباريستا وركن المشروبات (Barista & Beverage Area)',
    ccps: [
      'CCP 1 (حفظ وتبخير الحليب): حفظ الحليب الطازج تحت 5°م، وتبخيره بين 60°م و65°م دون تجاوز 70°م، وممنوع إعادة تبخير حليب سبق تسخينه.',
    ],
    items: [
      'عصا البخار (Steam Wand): مسحها فورًا وتطهيرها وإطلاق البخار (Purge) قبل وبعد كل تبخير للحليب.',
      'آلة القهوة والمطحنة: تنظيف رأس المجموعة (Group head) والمطحنة وتفريغ درج البقايا (Knock box) باستمرار.',
      'صانعة الثلج ومغرفة الثلج: تنظيف وتطهير يومي، وعدم ترك المغرفة داخل الثلج أو استخدام الأكواب الزجاجية لجرف الثلج.',
    ],
  },
  {
    id: 'service',
    group: 'الأقسام التشغيلية الأساسية',
    title: '4. الصالة وخدمة العملاء (Service & Front of House)',
    ccps: [
      'CCP 1 (منطقة الخطر الحراري): عدم ترك الأطعمة الجاهزة للتقديم بين 5°م و60°م لأكثر من ساعتين؛ الساخن فوق 60°م والبارد تحت 5°م.',
    ],
    items: [
      'المظهر العام والسلوك: الزي الرسمي، تغطية الشعر/العناية باللحية، وعدم لمس الوجه أو الشعر أثناء الخدمة.',
      'نظافة الطاولات والأثاث: مسح وتطهير بين كل عميل وآخر بفوط ومطهرات مخصصة للصالة فقط.',
      'مناولة الأدوات والأطعمة: سحب أدوات المائدة والأكواب من القواعد أو المقابض دون لمس الحواف أو الداخل.',
      'متابعة السخانات والمبردات في البوفيه والعرض لضبط الحرارة المستمرة.',
    ],
  },
  {
    id: 'store',
    group: 'المخازن والتشغيل اليومي',
    title: '5. المخازن والاستلام والـ FIFO (Store & Receiving)',
    ccps: [
      'CCP (سلامة التبريد والتجميد في المخازن): التبريد أقل من 5°م والتجميد -18°م أو أقل، وتدقيق الاستلام وفحص الشهادات والتغليف.',
    ],
    items: [
      'تطبيق FIFO / FEFO: ترتيب الأصناف الجديدة خلف القديمة وتقديم الأقرب انتهاءً للصلاحية.',
      'فصل المواد غير الغذائية (المنظفات، المبيدات، التعبئة) عن الأغذية والمشروبات بمسافات أو فواصل واضحة.',
      'رفع الكراتين والأجولة عن الأرض بمسافة لا تقل عن 15 سم، وترك مسافة عن الحوائط وعدم تكديس الأرفف.',
      'بطاقات التعريف والصلاحية (ملصقات 57x30 مم) بتاريخ الإنتاج/التحضير والانتهاء على كل عبوة مفتوحة أو معاد تعبئتها.',
    ],
  },
  {
    id: 'pos_delivery',
    group: 'المخازن والتشغيل اليومي',
    title: '6. الكاشير والكابتن والديليفري (POS, Captain & Delivery)',
    ccps: [
      'تدقيق الفواتير والطلبات (Order & Void Audit): مراجعة المرتجعات والخصومات والإلغاءات، واستبعاد الضيافة والأوفيسر من حسابات أداء الكباتن.',
      'تدقيق زمن التوصيل والحرارة لتقليل بقاء الأغذية الحساسة في منطقة الخطر الحراري.',
    ],
    items: [
      'تسجيل الحساسية الغذائية (Allergens)، درجات التسوية، واستثناءات المكونات بوضوح على تذكرة الطلب.',
      'مطابقة الأصناف والكميات والملحقات مع الفاتورة قبل خروج الأوردر من الكاونتر أو الطيار.',
      'إغلاق أكياس وعلب التوصيل بإحكام وفصل الساخن عن البارد في شنطة التوصيل.',
      'غسيل وتطهير شنط التوصيل وصناديق العزل دورياً ونظافة وتهوية وسيلة النقل.',
    ],
  },
  {
    id: 'maintenance_pest',
    group: 'الصيانة والتدقيق والجودة',
    title: '7. الصيانة ومكافحة الآفات (Maintenance & Pest Control)',
    ccps: [
      'تدقيق سجل الصيانة والآفات: مطابقة زيارات المكافحة والصيانة الوقائية مع الأعطال، ومنع تشغيل أي معدة تؤثر على سلامة الغذاء قبل إصلاحها.',
    ],
    items: [
      'معايرة موازين الحرارة بالثلج المجروش (0°م) أو الماء المغلي (100°م) وضبط أو استبدال الجهاز المنحرف.',
      'فحص جوانات أبواب الثلاجات، كفاءة الشفاطات والفلاتر، عدم وجود تسريبات، وسلامة الإضاءة بأغطية واقية.',
      'مراجعة مصائد الحشرات واللاصقات والطعوم وإحكام الأبواب السفلية وشبك النوافذ ومصارف الأرضيات.',
    ],
  },
  {
    id: 'admin_audit',
    group: 'الصيانة والتدقيق والجودة',
    title: '8. التدقيق الإداري والرقابي (Management & Operational Audits)',
    ccps: [
      'التدقيق المفاجئ (Unannounced Spot Audit) وتدقيق السجلات في وقتها الفعلي وليس بأثر رجعي.',
    ],
    items: [
      'مراجعة سجلات الحرارة والتنظيف والصيانة والاستلام مع توقيع المسؤول والمراجع.',
      'تدقيق الهدر والتشغيل: مقارنة الاستهلاك الفعلي والـ BOM مع المبيعات وحصر الهالك (تالف، مرتجع، محروق).',
      'تدقيق الجاهزية والتدريب للعاملين الجدد وتوافر أدوات الغسيل والتعقيم والقياس باستمرار.',
    ],
  },
  {
    id: 'traceability_facility_prep',
    group: 'التتبع والمنشأة وجودة التحضير',
    title: '9. التتبع والاستدعاء، المنشأة، وجودة التحضير والـ BOM',
    ccps: [
      'تدقيق جاهزية التتبع (Mock Recall Audit)، مطابقة الجهات الرقابية، وتدقيق الفجوة بين النظري والفعلي (BOM & Waste Audit).',
    ],
    items: [
      'ربط كل دفعة خام أو تحضير برقم تشغيلة وتوثيقها على ملصقات 57x30 مم، وعزل الأصناف المشتبه بها وإيقاف بيعها فوراً.',
      'توثيق الشكاوى والحوادث الغذائية ومراجعة الكاميرات والحرارة لتلك الفترة.',
      'سلامة الأسطح الملامسة للغذاء، الأرضيات غير الزلقة وميول الصرف، الجدران والأسقف، والمياه والثلج والتهوية.',
      'الالتزام بالوصفات والأوزان بالجرام/المللي، تبريد المطبوخ قبل التغليف/التجميد، وعدم خلط دفعات قديمة بأخرى جديدة.',
    ],
  },
  {
    id: 'shift_crisis_allergens_safety',
    group: 'الورديات والطوارئ والحساسية والسلامة',
    title: '10. تسليم الورديات، الأزمات، الحساسية، التراخيص، والسلامة المهنية',
    ccps: [
      'تدقيق استمرارية الورديات، جاهزية خطة الطوارئ، مصفوفة الحساسية، الجاهزية للتفتيش الرسمي، وسجل الإصابات والسلامة.',
    ],
    items: [
      'تسجيل حرارة الثلاجات والأعطال والنواقص وطلبات الصيانة عند تسليم الوردية واستبعاد الضيافة والأوفيسر من حسابات الكباتن.',
      'خطة الطوارئ عند انقطاع الكهرباء أو التبريد أو المياه أو تعطل السيستم والطابعات.',
      'حصر مسببات الحساسية (الغلوتين، المكسرات، الفول السوداني، الألبان، البيض، الأسماك، القشريات، السمسم) ومنع التلوث المتبادل.',
      'سريان التراخيص والشهادات الصحية وتغطية الجروح بضمادات مقاومة للماء وواضحة اللون.',
      'المناولة الآمنة للأواني الساخنة (فوط جافة/جوانتيات مناسبة وليست مبللة)، سلامة السكاكين والأرضيات، وتخفيف إجهاد الذروة.',
    ],
  },
  {
    id: 'suppliers_feedback_ci',
    group: 'الموردين والعملاء والتحسين والسيستم',
    title: '11. الموردين، تجربة العميل، التحسين المستمر، وأمن السيستم والفروع',
    ccps: [
      'Vendor Scorecard، تدقيق أسباب الشكاوى والمرتجعات، قياس أثر التدريب، وتدقيق الصلاحيات والحركات الاستثنائية.',
    ],
    items: [
      'متابعة الالتزام الحراري للموردين، ثبات الجودة والمواصفات، والالتزام بالمواعيد ونسب الرفض.',
      'رصد ملاحظات العملاء وربط الشكاوى المتكررة بالسبب الجذري وتحديث SOPs ومؤشرات الأداء (KPIs).',
      'حصر الصلاحيات حسب الدور (RBAC)، تسجيل الحركات الحساسة (Audit Trail)، النسخ الاحتياطي، وضوابط العمالة المؤقتة والبيئة وتعدد الفروع.',
    ],
  },
  {
    id: 'finance_opening_closing_special',
    group: 'المالية والجاهزية والإغلاق والأركان الخاصة',
    title: '12. الرقابة المالية، ما قبل الافتتاح، الإغلاق النهائي، توازن الورديات، والأركان الخاصة',
    ccps: [
      'تدقيق تقفيل الوردية والخزائن، اعتماد الافتتاح (Go-Live Sign-Off)، وإغلاق نهاية اليوم (Closing Sign-Off).',
    ],
    items: [
      'مطابقة النقدي والبطاقات والديليفري ومراقبة الخصومات والإلغاءات والضيافة والأوفيسر وتوزيع التبس.',
      'جاهزية المعدات والحرارة والتهوية والخامات وملصقات 57x30 مم والمطهرات والصالة والسيستم قبل الافتتاح أو إعادة التشغيل.',
      'إطفاء المعدات غير المستمرة وغلق محابس الغاز والمياه وتأمين الثلاجات والمخازن والخزينة والأبواب في نهاية اليوم.',
      'بدائل الغياب السريع، منع إرهاق الورديات المتتالية، وضوابط الأركان الإضافية والضيافة الخاصة.',
      'فحص الزجاج والأدوات الهشة والتعامل الفوري مع الكسر، التذوق الآمن بملعقة جديدة، ضبط الهواتف ومنع الأكل/الشرب/التدخين أو الفيب في مناطق العمل، وفك وتنظيف وتطهير المعدات المتخصصة.',
    ],
  },
]

export default function HaccpChecklistView({ currentUser, onChecklistLogged }) {
  const [selectedSectionId, setSelectedSectionId] = useState(HACCP_SECTIONS[0].id)
  const [checkedMap, setCheckedMap] = useState({})
  const [statusMsg, setStatusMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const currentSection = useMemo(
    () => HACCP_SECTIONS.find((s) => s.id === selectedSectionId) || HACCP_SECTIONS[0],
    [selectedSectionId]
  )

  const toggleItem = (sectionId, idx) => {
    const key = `${sectionId}__${idx}`
    setCheckedMap((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const handleLogSectionAudit = async () => {
    setBusy(true)
    setStatusMsg('')
    setErrorMsg('')
    try {
      const completedCount = currentSection.items.filter(
        (_, idx) => checkedMap[`${currentSection.id}__${idx}`]
      ).length

      if (typeof qualityPrintExcelEngine.recordHaccpReading === 'function') {
        await qualityPrintExcelEngine.recordHaccpReading({
          restaurantId: currentUser?.restaurantId || 'rest_main',
          branchId: currentUser?.branchId || 'br_1',
          checkpointName: `${currentSection.title} (${completedCount}/${currentSection.items.length})`,
          category: 'checklist_audit',
          value: completedCount,
          unit: 'items_checked',
          minAllowed: 0,
          maxAllowed: currentSection.items.length,
          actor: currentUser,
        })
      }

      setStatusMsg(
        `تم توثيق مراجعة (${currentSection.title}) بعدد ${completedCount} من ${currentSection.items.length} بنود.`
      )
      if (onChecklistLogged) await onChecklistLogged()
    } catch (err) {
      setErrorMsg(err?.message || 'تعذر تسجيل مراجعة القائمة')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      style={{
        border: '1px solid #ddd',
        borderRadius: '8px',
        padding: '16px',
        background: '#fff',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '10px',
          marginBottom: '12px',
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: '18px' }}>قوائم المراجعة والتدقيق ونظام الهاسب (HACCP)</h2>
          <div style={{ color: '#555', fontSize: '13px' }}>
            7 مبادئ للهاسب — نقاط التحكم الحرجة (CCPs) — فحص الأقسام والرقابة والتشغيل
          </div>
        </div>

        <select
          aria-label="اختيار قائمة المتابعة أو القسم"
          value={selectedSectionId}
          onChange={(e) => {
            setSelectedSectionId(e.target.value)
            setStatusMsg('')
            setErrorMsg('')
          }}
          style={{
            padding: '8px 12px',
            borderRadius: '6px',
            border: '1px solid #bbb',
            minWidth: '280px',
            background: '#fafafa',
          }}
        >
          {HACCP_SECTIONS.map((sec) => (
            <option key={sec.id} value={sec.id}>
              {sec.title}
            </option>
          ))}
        </select>
      </div>

      {/* أزرار تنقل سريعة بين الأقسام */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '14px' }}>
        {HACCP_SECTIONS.map((sec) => {
          const active = sec.id === currentSection.id
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => {
                setSelectedSectionId(sec.id)
                setStatusMsg('')
                setErrorMsg('')
              }}
              style={{
                padding: '6px 10px',
                borderRadius: '6px',
                border: active ? '1px solid #111' : '1px solid #ddd',
                background: active ? '#111' : '#f7f7f7',
                color: active ? '#fff' : '#222',
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              {sec.title.split('(')[0].trim()}
            </button>
          )
        })}
      </div>

      {statusMsg && (
        <div
          style={{
            padding: '10px 12px',
            marginBottom: '10px',
            background: '#eefaf0',
            border: '1px solid #9fd4ab',
            borderRadius: '6px',
          }}
        >
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div
          style={{
            padding: '10px 12px',
            marginBottom: '10px',
            background: '#fff1f0',
            border: '1px solid #f5a39c',
            borderRadius: '6px',
          }}
        >
          {errorMsg}
        </div>
      )}

      {/* نقاط التحكم الحرجة CCPs */}
      {currentSection.ccps?.length > 0 && (
        <div
          style={{
            padding: '12px',
            marginBottom: '14px',
            background: '#fff9eb',
            border: '1px solid #f0d080',
            borderRadius: '6px',
          }}
        >
          <strong style={{ display: 'block', marginBottom: '6px' }}>
            نقاط التحكم الحرجة والرقابة (CCPs & Audits):
          </strong>
          <ul style={{ margin: 0, paddingRight: '18px' }}>
            {currentSection.ccps.map((ccp, i) => (
              <li key={i} style={{ marginBottom: '4px', fontSize: '14px' }}>
                {ccp}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* بنود قائمة المراجعة */}
      <div style={{ display: 'grid', gap: '8px', marginBottom: '14px' }}>
        {currentSection.items.map((item, idx) => {
          const key = `${currentSection.id}__${idx}`
          const checked = Boolean(checkedMap[key])
          return (
            <label
              key={key}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
                padding: '10px 12px',
                border: '1px solid #e6e6e6',
                borderRadius: '6px',
                background: checked ? '#f6fff8' : '#fafafa',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggleItem(currentSection.id, idx)}
                style={{ marginTop: '4px' }}
              />
              <span style={{ fontSize: '14px' }}>{item}</span>
            </label>
          )
        })}
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={handleLogSectionAudit}
        style={{
          padding: '9px 16px',
          background: '#1b5e20',
          color: '#fff',
          border: 'none',
          borderRadius: '6px',
          fontWeight: 'bold',
          cursor: 'pointer',
        }}
      >
        اعتماد وتسجيل مراجعة القائمة
      </button>
    </section>
  )
          }
