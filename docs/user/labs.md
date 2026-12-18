# Evaluate agents and record experiments

Open **Agent Studio** from the dashboard. Choose a project before opening **Playground** or **Research**. Both tools use the current device and profile for saved records. An agent run creates a regular chat on the selected T3 host and counts toward your provider usage.

## Compare two prompts or models

1. In **Playground**, write a shared task and a short rubric. For a thesis project, you might ask for an explanation of a classification error and judge whether the answer separates evidence from speculation.
2. Set up two to five entries. Vary one condition at a time. Choose different models or reasoning levels for the same prompt, or use the same model with different extra instructions. Choose **Paste an answer** to compare existing responses without running an agent.
3. Choose **Save trial**. For each live entry, choose **Run** separately. Each chat receives the shared task followed by that entry’s extra instructions. The rubric stays local. All runs share the project folder, so use analysis tasks that leave the files unchanged.
4. Check **Open chat** if an agent needs input. Once the runs finish, choose **Start blind review**. Studio collects the answer to the initial task from each run and shuffles the responses. Any later follow-up replies stay in the original chat.
5. Rate every answer from 1 to 5. Add evaluation notes and choose **Lock scores and reveal** to see the sources. Scores are final. Use **Repeat trial** to prepare a fresh comparison.

The review hides source labels, but a model may identify itself in its response. Run durations appear when timing data is available for the evaluated run. The model table counts rated agent responses, including tied winners. Pasted answers stay out of those aggregates. The table combines tasks and prompting styles, so compare like-for-like trials before drawing conclusions.

**Export results** downloads the scored trial as JSON. Each answer must fit within 24,000 characters. For longer answers, compare equivalent excerpts using **Paste an answer**.

## Record a reproducible experiment

1. Open **Research → New experiment**. Record the exact dataset version, split, preprocessing, model checkpoint, hyperparameters, seed and command. Verify the Git revision when working with a previous run or uncommitted changes. Saving a command only records text.
2. Enter metrics now or after the run. Use one numeric value per line, with consistent names and units across experiments. For example

   ```text
   macro_f1 = 0.851
   loss = 2.41e-1
   runtime_seconds = 131.4
   ```

3. Choose **Save experiment**. Under **Agent run**, optionally start a new agent with explicit instructions, or link an existing chat from this project. Starting an agent sends the instructions to a chat titled with your experiment name. Include any settings or files the agent needs in those instructions.
4. When the run finishes, capture the initial response. For an existing chat linked manually, capture its latest completed reply. A captured reply is a snapshot. Review any proposed metric lines against your actual results before selecting **Add these metrics**. Existing metrics stay intact. Use **Edit** to correct them.
5. Use **Repeat** to create another record with the same settings, then change the name and seed or configuration. Choose up to six rows to compare. The first selected row is the baseline. A positive difference means the value increased, which may be undesirable for metrics such as loss.
6. Download **LaTeX table** for the raw scores or **JSON** for selected full records. Missing metrics appear as a dash. If two runs share a name, rename them before exporting.

Use **Export all** for a local snapshot of the experiment log. JSON files can include prompts, private notes, file paths and agent replies. Check them before sharing. Unsaved drafts can be lost when switching projects or tools. If storage fills, export records and remove older ones. Unlinking or deleting a local record leaves the underlying chats, files and active runs in place.
