// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { KAFKA_LAB, hasKafkaPack } from '../../services/kafkaLab/lab';
import { DATABRICKS_LAB, hasDatabricksPack } from '../../services/databricksLab/lab';
import type { SubjectCapabilityProfile } from '../../types/capabilities';
import type { Subject } from '../../types/subject';

/** Which lab Home offers a preparation, and whether it is open. */
export function homeLab(subject: Subject, capabilities: SubjectCapabilityProfile) {
  const hasLakehouse = capabilities.lakehouseLab;
  // Which lab this preparation's Learning Lab opens: the Lakehouse Lab, else the Kafka Lab for a preparation with the
  // Kafka guide, else the ADF Behaviour Lab (the only other lab a preparation can have).
  const hasKafkaLab = !hasLakehouse && hasKafkaPack(subject);
  // The Databricks Lab comes with the Databricks guide: beside the Lakehouse Lab for the seeded Databricks skill,
  // or as the preparation's lab for any other one with the pack.
  const hasDatabricksLab = !hasKafkaLab && hasDatabricksPack(subject);
  const labIsDatabricks = !hasLakehouse && hasDatabricksLab;
  const labPath = hasLakehouse ? '/databricks-sandbox' : hasKafkaLab ? KAFKA_LAB.basePath : labIsDatabricks ? DATABRICKS_LAB.basePath : '/lab/adf';
  const labOpen = hasLakehouse ? 'Open Lakehouse Lab' : hasKafkaLab ? 'Open Kafka Lab' : labIsDatabricks ? 'Open Databricks Lab' : 'Open Behaviour Lab';
  const isLabAvailable = capabilities.learningLabStatus === 'AVAILABLE';
  const isLabPending = capabilities.learningLabStatus === 'INTEGRATION_PENDING';
  return {
    hasLakehouse, hasKafkaLab, hasDatabricksLab, labIsDatabricks, labPath, labOpen, isLabAvailable, isLabPending,
  };
}

export type HomeLab = ReturnType<typeof homeLab>;
