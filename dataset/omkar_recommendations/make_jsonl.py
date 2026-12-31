import csv, json

SYSTEM = "You are CAIQ. Return valid JSON."
TASK = "recommendation"  # confirm the exact task name with your team lead

outputs = {"train": [], "validation": [], "test": []}
with open("data.csv", encoding="utf-8") as f:
    for row in csv.DictReader(f):
        json.loads(row["output"])  # fails loudly if the output isn't valid JSON
        record = {"messages": [
            {"role": "system", "content": SYSTEM},
            {"role": "user", "content": f"Task: {TASK}. {row['input']}"},
            {"role": "assistant", "content": row["output"]},
        ]}
        outputs[row["split"]].append(record)

for split, records in outputs.items():
    with open(f"{split}.jsonl", "w", encoding="utf-8") as f:
        for r in records:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(split, len(records))
