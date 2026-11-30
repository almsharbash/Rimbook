

## Phase 15.4 — Restore Concurrency Lock
- Added a restore lock in the main data core.
- Blocks ordinary transactions and direct saves while restore is active.
- Allows only the restore replacement path while locked.
- Prevents a second restore from starting concurrently.
- Guarantees lock release with `finally` on full and legacy restore paths.
- Added tests for lock behavior and restore failure cleanup.
- Node test suite: 53/53 passed.


## Phase 15.5 — توسيع حماية الاستعادة
- حماية عمليات الحفظ في الوحدات المستقلة أثناء الاستعادة الشاملة.
- تصريح كتابة داخلي محدود للاستيراد والتراجع فقط خلال الاستعادة.
## Phase 16.7
- إزالة مربع ربط ملف العامل غير العملي من واجهة الحساب الشخصي.
- الحفاظ على سجلات العمال وبياناتهم دون تغيير.
- إضافة اختبار يمنع ظهور مربع الربط مجددًا.
