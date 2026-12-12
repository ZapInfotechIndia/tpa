const STEP_META = {
  1: { name: 'Admission & PreAuth', page: 'admission.html' },
  2: { name: 'Enhancement',         page: 'enhancement.html' },
  3: { name: 'Discharge',           page: 'discharge.html' },
  4: { name: 'Settlement',          page: 'settlement.html' },
  5: { name: 'Payment',             page: 'payment.html' },
  6: { name: 'Reconsideration',     page: null }, // optional
};

function computeWorkflowFlags(db, admissionId) {
  const admission = db.get('SELECT admission_id, current_status FROM admissions WHERE admission_id = ?', admissionId);
  if (!admission) return null;

  const st = admission.current_status;

  const step3Statuses = ['DISCHARGED', 'SETTLEMENT_PENDING', 'SETTLEMENT_SUBMITTED', 'PAYMENT_PENDING', 'PARTIAL_PAYMENT', 'PAYMENT_RECEIVED', 'CLOSED'];
  const step4Statuses = ['SETTLEMENT_SUBMITTED', 'PAYMENT_PENDING', 'PARTIAL_PAYMENT', 'PAYMENT_RECEIVED', 'CLOSED'];

  const step1Done = true;

  const discharge = db.get("SELECT discharge_id, final_bill_amount FROM discharges WHERE admission_id = ?", admissionId);
  const dischargeDoc = db.get("SELECT document_id FROM documents WHERE admission_id = ? AND category LIKE '%Discharge%' LIMIT 1", admissionId);
  const step3Done = !!(discharge && discharge.final_bill_amount > 0) || !!dischargeDoc || step3Statuses.includes(st);

  const settlement = db.get("SELECT settlement_id, settlement_status FROM settlements WHERE admission_id = ?", admissionId);
  const settlementDoc = db.get("SELECT document_id FROM documents WHERE admission_id = ? AND category LIKE '%Settlement%' LIMIT 1", admissionId);
  const step4Done = !!(settlement && settlement.settlement_status === 'SUBMITTED') || !!settlementDoc || step4Statuses.includes(st);

  const paymentRow = db.get("SELECT COUNT(*) as cnt FROM payments WHERE admission_id = ?", admissionId);
  const step5Done = !!(paymentRow && paymentRow.cnt > 0) || st === 'CLOSED';

  return {
    admissionId,
    currentStatus: admission.current_status,
    step1Done,
    step2Done: true,
    step3Done,
    step4Done,
    step5Done,
    step6Done: true,
  };
}

function checkWorkflowStep(db, admissionId, requiredStep) {
  const flags = computeWorkflowFlags(db, admissionId);

  if (!flags) {
    return { allowed: false, pendingStep: null, pendingStepName: null, message: 'Admission record not found.' };
  }

  const prerequisites = [];
  if (requiredStep >= 3 && !flags.step1Done) prerequisites.push(1);
  if (requiredStep >= 4 && !flags.step3Done) prerequisites.push(3);
  if (requiredStep >= 5 && !flags.step4Done) prerequisites.push(4);

  if (prerequisites.length === 0) {
    return { allowed: true, pendingStep: null, pendingStepName: null, message: null };
  }

  const firstPending = prerequisites[0];
  const meta = STEP_META[firstPending];
  return {
    allowed: false,
    pendingStep: firstPending,
    pendingStepName: meta ? meta.name : `Step ${firstPending}`,
    message: `Step ${firstPending} (${meta ? meta.name : ''}) must be completed before proceeding.`
  };
}

function getWorkflowStatus(db, admissionId) {
  const flags = computeWorkflowFlags(db, admissionId);
  if (!flags) return null;

  const stepDone = [null, flags.step1Done, flags.step2Done, flags.step3Done, flags.step4Done, flags.step5Done, flags.step6Done];
  
  if (flags.currentStatus === 'DISCHARGE_PENDING') stepDone[3] = false;
  if (flags.currentStatus === 'SETTLEMENT_PENDING') stepDone[4] = false;
  if (flags.currentStatus === 'PAYMENT_PENDING' || flags.currentStatus === 'PARTIAL_PAYMENT') stepDone[5] = false;

  const steps = [1, 2, 3, 4, 5, 6].map(n => {
    const meta = STEP_META[n];
    const isOptional = n === 2 || n === 6;
    let status;
    if (stepDone[n]) {
      status = 'COMPLETED';
    } else if (isOptional) {
      status = 'OPTIONAL';
    } else {
      const prereqsMet = n <= 1 || stepDone[n - 1] || (n === 3 && stepDone[1]) || (n === 4 && stepDone[3]) || (n === 5 && stepDone[4]);
      status = prereqsMet ? 'PENDING' : 'LOCKED';
      if (n === 3) status = stepDone[1] ? 'PENDING' : 'LOCKED';
      if (n === 4) status = stepDone[3] ? 'PENDING' : 'LOCKED';
      if (n === 5) status = stepDone[4] ? 'PENDING' : 'LOCKED';
    }

    return {
      step: n,
      name: meta ? meta.name : `Step ${n}`,
      status,
      optional: isOptional,
      navigateTo: (meta && meta.page && status === 'PENDING') ? meta.page : null
    };
  });

  const nextRequired = steps.find(s => s.status === 'PENDING' && !s.optional) || null;

  let currentStep = 0;
  if (flags.step5Done) currentStep = 5;
  else if (flags.step4Done) currentStep = 4;
  else if (flags.step3Done) currentStep = 3;
  else if (flags.step1Done) currentStep = 1;

  return {
    admissionId,
    currentStatus: flags.currentStatus,
    currentStep,
    steps,
    nextRequiredStep: nextRequired ? { step: nextRequired.step, name: nextRequired.name, navigateTo: nextRequired.navigateTo } : null
  };
}

module.exports = { checkWorkflowStep, getWorkflowStatus, computeWorkflowFlags };
