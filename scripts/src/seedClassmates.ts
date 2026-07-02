import { db, studentsTable } from "@workspace/db";
import { sql } from "drizzle-orm";

// Parsed from Sitare-University org member list
const classmates: { username: string; name: string }[] = [
  { username: "1212ekta", name: "Ekta Kumari" },
  { username: "aadityaraj2532", name: "Aadi" },
  { username: "Abhishek-Singh-2008", name: "Abhishek Singh" },
  { username: "ADHIINSVY13", name: "Divyanshi Sahu" },
  { username: "Adityasingh2808", name: "Aditya" },
  { username: "afzl-raza", name: "Afzl Raza" },
  { username: "Ajayyadav1234735", name: "Ashwin Yadav" },
  { username: "Ajit2908", name: "Ajit" },
  { username: "Akankshakushwahaa", name: "Akanksha Kushwaha" },
  { username: "akhtarjamal10", name: "Akhtar Jamal" },
  { username: "Alok-work23", name: "Alok" },
  { username: "amansingh1207", name: "Aman Singh" },
  { username: "AmitShah13", name: "Amit Shah" },
  { username: "AnandPandey", name: "Anand Kumar Pandey" },
  { username: "anandsingh-sitare", name: "Anand Singh" },
  { username: "ankitmehta", name: "Ankit Mehta" },
  { username: "Anoop1230-tech", name: "Anoop" },
  { username: "Anshu16-coder", name: "Anshu Kumar" },
  { username: "Anuradhatiwari01", name: "Anuradha Tiwari" },
  { username: "Anushri488", name: "Anushri" },
  { username: "Aradhya6394", name: "Aradhya Patel" },
  { username: "arjunkadampatil", name: "Arjun Kadam" },
  { username: "Arpita-Tripathi", name: "Arpita Tripathi" },
  { username: "Arun404notfound", name: "Arun Kumar" },
  { username: "arunchowdary-1", name: "Arun Chowdary" },
  { username: "aryan2006-saini", name: "Aryan Saini" },
  { username: "AyushYadav-rgb477", name: "Ayush Yadav" },
  { username: "Bhagwati23", name: "Bhagwati" },
  { username: "bhaskarmahato03", name: "Bhaskar Mahato" },
  { username: "bocchi277", name: "Bochhi" },
  { username: "chiranjeetbiswas", name: "Chiranjeet Biswas" },
  { username: "chundawat-h", name: "Chundawat H" },
  { username: "Coder-Vinay-Arc", name: "Vinay" },
  { username: "debangsumisra", name: "Debangsu Misra" },
  { username: "DeepakMandal12", name: "Deepak Mandal" },
  { username: "Dilip0552", name: "Dilip Suthar" },
  { username: "Dilip656", name: "Dilip" },
  { username: "Disha-01-alt", name: "Disha" },
  { username: "Flashrandom", name: "Gaurav Rathore" },
  { username: "GAURAV-TIWARI-ux", name: "Gaurav Tiwari" },
  { username: "gaurav-vv", name: "Gaurav" },
  { username: "Guman-Singh-Rajpoot", name: "Guman Singh Rajpoot" },
  { username: "harisingh294", name: "Harisingh" },
  { username: "Harshchourasiyaa", name: "Harsh Chourasiya" },
  { username: "Harshu-vijay", name: "Harshit Chaturvedi" },
  { username: "Himanshu-86", name: "Himanshu Kumar" },
  { username: "Hirak-abc", name: "Hirak Nath" },
  { username: "hiranya25", name: "Hiranya" },
  { username: "Iamdevsuyash", name: "Suyash" },
  { username: "Iampranjaldubey", name: "Pranjal Dubey" },
  { username: "iPriyadarshi", name: "Priyadarshi Kumar" },
  { username: "ISHANT57", name: "Ishant Bhoyar" },
  { username: "Jagritipandey625", name: "Jagriti Pandey" },
  { username: "Janu-Chaudhary", name: "Janu Chaudhary" },
  { username: "jatavajay", name: "Ajay Jatav" },
  { username: "JoelMoirangthem", name: "Joel Moirangthem" },
  { username: "khushiNarwariya", name: "Khushi Narwariya" },
  { username: "krsatish-Mahto", name: "Satish Mahto" },
  { username: "krtechie", name: "Karanpal Singh Ranawat" },
  { username: "kuldeep-saraswat", name: "Kuldeep Saraswat" },
  { username: "kumar-vishal01", name: "Vishal Kumar" },
  { username: "kumarAyush24029", name: "Ayush Soni" },
  { username: "lakhanrathor", name: "Lakhan Rathor" },
  { username: "mani6409", name: "Mani Kumar" },
  { username: "manish404debug", name: "Manish" },
  { username: "Manishchhaba07", name: "Manish Chhaba" },
  { username: "manishtiwari-45", name: "Manish Tiwari" },
  { username: "Manoj-Dewda", name: "Manoj Dewda" },
  { username: "manojk909", name: "Manoj Kharkar" },
  { username: "Mausam-kumari-tech", name: "Mausam Kumari" },
  { username: "mayankrajray", name: "Mayank Raj Ray" },
  { username: "Mehtab404", name: "Mehtab Alam" },
  { username: "MonisRepos", name: "Monis" },
  { username: "MonuRajpoot", name: "Monu Rajpoot" },
  { username: "NamanDamami", name: "Naman Damami" },
  { username: "Neeraj-NP", name: "Neeraj Parmar" },
  { username: "Nidhi-Code-Cell", name: "Nidhi" },
  { username: "Nikhil04-ai", name: "Nikhil" },
  { username: "NikhilChaurasiya01", name: "Nikhil Chaurasiya" },
  { username: "Nirmal-nm", name: "Nirmal Mewada" },
  { username: "NIRMAL20062", name: "Nirmal Kumar" },
  { username: "Ompalyadav-beep", name: "Ompal Yadav" },
  { username: "pawankushwahh", name: "Pawan Kushwah" },
  { username: "Pinkyrana398", name: "Pinky Rana" },
  { username: "pooransingh01", name: "Pooran Singh" },
  { username: "Prabhat7987", name: "Prabhat" },
  { username: "prachi-code-dhakad", name: "Prachi Dhakad" },
  { username: "pragatichauhan2207", name: "Pragati Chauhan" },
  { username: "Praveenkumar99488", name: "Praveen Kumar" },
  { username: "PREM2450", name: "Prem" },
  { username: "preranarajnag", name: "Prerana Rajnag" },
  { username: "Priyasaini7604", name: "Priya Saini" },
  { username: "PSKprem", name: "Prem Shankar Kushwaha" },
  { username: "pushpraj-2", name: "Pushpraj" },
  { username: "rahu-oss", name: "Rahu" },
  { username: "Rahulj02195", name: "Rahul Kumar Verma" },
  { username: "Rajeev-Cryptographer", name: "Rajeev" },
  { username: "rajiv-kumar-1478", name: "Rajiv Kumar" },
  { username: "Rakshita-0206", name: "Rakshita K Biradar" },
  { username: "Ramrajnagar", name: "Ramraj Nagar" },
  { username: "Rani553", name: "Rani" },
  { username: "Ranjeet2702", name: "Ranjeet Kumar Yadav" },
  { username: "Rathourdivyanshi6398", name: "Divyanshi Rathour" },
  { username: "RAVI-RAJPUT-UMATH", name: "Ravi Rajput" },
  { username: "Ravi000001", name: "Ravi Mourya" },
  { username: "RishiGoswami-code", name: "Chandan Giri" },
  { username: "RITESHJHA2244", name: "Ritesh Jha" },
  { username: "Rohitmalviya05", name: "Rohit Malviya" },
  { username: "Rohitprasad95albert", name: "Rohit Prasad" },
  { username: "Sai-maithri", name: "Sai Maithri" },
  { username: "Sajan0304", name: "Sajan Kumar" },
  { username: "Samina2005", name: "Samina" },
  { username: "Sandhya-Parmar09", name: "Sandhya Parmar" },
  { username: "sandhyakaushal", name: "Sandhya Kaushal" },
  { username: "sarthaks-29", name: "Sarthak" },
  { username: "shahidthisside", name: "Shahid Ansari" },
  { username: "Shalini-priya6299", name: "Shalini Priya" },
  { username: "sharma-mohit-2005", name: "Mohit Sharma" },
  { username: "Shivam-Shukla0", name: "Shivam Shukla" },
  { username: "shivamm-shukla", name: "Shivam Shukla" },
  { username: "Shivangdubey7", name: "Shivang Dubey" },
  { username: "shlok-0007", name: "Shlok" },
  { username: "shreyanks-1", name: "Shreyanks" },
  { username: "ShubhamKang", name: "Shubham Kang" },
  { username: "singhritik3133", name: "Ritik Singh" },
  { username: "sitare-amit", name: "Amit Singhal" },
  { username: "Sneha9903", name: "Sneha" },
  { username: "srivastavHimanshu4503", name: "Himanshu Srivastav" },
  { username: "sunny4992mishra", name: "Sunny Kumar" },
  { username: "Surveer686", name: "Surveer Singh Rao" },
  { username: "suzzy05", name: "Shilpi" },
  { username: "Swati89923", name: "Swati Kumari" },
  { username: "Tamnna-Parveen", name: "Tamnna Parveen" },
  { username: "tanamikaa", name: "Anamika Kumari" },
  { username: "trivedhchalla", name: "Trivedh Challa" },
  { username: "Ujjval-1", name: "Ujjval Baijal" },
  { username: "vb7860", name: "Vishal Bhardwaj" },
  { username: "Vinays-08", name: "Vinay Prajapati" },
  { username: "VIVEK342004", name: "Vivek Kumar" },
  { username: "VIVEKKUMAR7570", name: "Vivek Kumar" },
  { username: "YuvrajChirag", name: "Yuvraj Chirag" },
  { username: "yuvrajsinghbhati01", name: "Yuvraj Singh Bhati" },
];

async function main() {
  console.log(`Seeding ${classmates.length} Sitare-University classmates...`);

  // Delete the old fake placeholder students (those with Batch 2024-A/B/C)
  await db.execute(
    sql`DELETE FROM students WHERE batch IN ('Batch 2024-A', 'Batch 2024-B', 'Batch 2024-C')`
  );
  console.log("Removed old placeholder students.");

  let added = 0;
  let skipped = 0;

  for (const student of classmates) {
    try {
      // onConflictDoNothing resolves normally on a duplicate, so use the returned
      // rows to tell a real insert from a skipped one.
      const inserted = await db
        .insert(studentsTable)
        .values({
          username: student.username,
          name: student.name,
          batch: "Sitare-University",
          avatarUrl: `https://github.com/${student.username}.png`,
        })
        .onConflictDoNothing()
        .returning({ id: studentsTable.id });
      if (inserted.length > 0) added++;
      else skipped++;
    } catch (err) {
      console.error(`Failed to insert ${student.username}:`, err);
      skipped++;
    }
  }

  console.log(`Done! Added: ${added}, Skipped (already existed): ${skipped}`);
  console.log(`Total classmates processed: ${classmates.length}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
