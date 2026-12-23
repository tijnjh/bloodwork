import type { Example } from './types'

export const EXAMPLES: [Example, ...Array<Example>] = [
  {
    name: 'Blood types',
    code: `// who can give red cells to whom? press run, or ⌘↵

@derive(Copy)
struct BloodType {
    a: bool
    b: bool
    rh: bool
}

fn can_donate(donor: BloodType, patient: BloodType) -> bool {
    (!donor.a || patient.a) && (!donor.b || patient.b) && (!donor.rh || patient.rh)
}

fn blood_type(i: u64) -> BloodType {
    BloodType { a: i % 2 == 1, b: i % 4 >= 2, rh: i >= 4 }
}

fn label(t: BloodType) -> str {
    let group = if t.a && t.b { "AB" } else if t.a { "A" } else if t.b { "B" } else { "O" }
    let sign = if t.rh { "+" } else { "-" }
    "\${group}\${sign}"
}

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError } {
    for d in 0..8u64 {
        let donor = blood_type(d)
        let row = "\${label(donor)}\\t gives to"
        for p in 0..8u64 {
            let patient = blood_type(p)
            if can_donate(donor, patient) {
                row.push(" ")
                row.push(label(patient))
            }
        }
        row.push("\\n")
        std.sys.Stdio.write_out(row)?
    }
}
`,
  },
  {
    name: 'Services',
    code: `// a function lists the services it uses. swap the layer and the code stays the same

service Lab {
    fn count_cells(patient: str) -> u64
}

layer Steady: Lab {
    fn count_cells(patient: str) -> u64 { 42 }
}

layer ByName: Lab {
    fn count_cells(patient: str) -> u64 { patient.len() * 7 }
}

fn report(patient: str) -> str needs { Lab } {
    "\${patient}: \${Lab.count_cells(patient)}\\n"
}

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError } {
    provide { Steady } {
        std.sys.Stdio.write_out(report("ada"))?
    }
    provide { ByName } {
        std.sys.Stdio.write_out(report("ada"))?
    }
}
`,
  },
  {
    name: 'Failures',
    code: `// failures are part of the signature, and have to be handled or passed on

@derive(Copy)
struct TooLittle { ml: u64 }

fn donate(ml: u64) -> u64 fails { TooLittle } {
    if ml < 450 { fail TooLittle { ml } }
    ml - 450
}

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError } {
    let volumes: Vec<u64> = [900, 500, 200]
    for have in volumes {
        let line = try {
            let left = donate(have)?
            "\${have} ml: donated, \${left} ml left\\n"
        } catch {
            TooLittle { ml } => "\${ml} ml: not enough\\n"
        }
        std.sys.Stdio.write_out(line)?
    }
}
`,
  },
  {
    name: 'Ownership',
    refused: true,
    code: `// this one is supposed to be refused: \`samples\` is used after it was moved

fn store(move samples: Vec<str>) -> u64 {
    samples.len()
}

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError } {
    let samples: Vec<str> = ["first", "second"]
    let count = store(move samples)
    std.sys.Stdio.write_out("\${count} stored, the first is \${samples[0]}\\n")?
}
`,
  },
  {
    name: 'Crash',
    code: `// there is no sample 3. a dev build tells you where it went wrong

fn pick(samples: Vec<u64>, i: u64) -> u64 {
    samples[i]
}

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError } {
    let samples: Vec<u64> = [7, 8, 9]
    std.sys.Stdio.write_out("taking sample 3 of 3\\n")?
    std.sys.Stdio.write_out("\${pick(samples, 3)}\\n")?
}
`,
  },
]
