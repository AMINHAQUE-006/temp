import { context, run } from "./environment.mjs";

await run(async () => {
  const email = process.env.TEAMLY_ADMIN_EMAIL?.trim().toLowerCase();
  const name = process.env.TEAMLY_ADMIN_NAME?.trim() || "Amin";
  const password = process.env.TEAMLY_ADMIN_PASSWORD;

  // Validate administrator credentials
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new Error("Configure TEAMLY_ADMIN_EMAIL.");

  if (password !== undefined && password.length < 8)
    throw new Error(
      "TEAMLY_ADMIN_PASSWORD must contain at least 8 characters.",
    );

  const { auth, db, org, orgId } = context();

  const existingOrg = await org.get();

  if (existingOrg.exists && existingOrg.data().product !== "Teamly")
    throw new Error("Organization ownership conflict.");

  let user;

  try {
    user = await auth.getUserByEmail(email);
  } catch (error) {
    if (error.code !== "auth/user-not-found") throw error;
  }

  if (existingOrg.exists && existingOrg.data().primaryAdminUid !== user?.uid)
    throw new Error("Primary administrator differs. No changes made.");

  if (
    user?.customClaims?.teamlyOrganizationId &&
    user.customClaims.teamlyOrganizationId !== orgId
  )
    throw new Error("User belongs to another organization.");

  // Create administrator if not already registered
  if (!user) {
    user = await auth.createUser({
      email,
      displayName: name,
      disabled: false,
      ...(password ? { password } : {}),
    });
  }

  const stamp = new Date().toISOString();

  await db.runTransaction(async (tx) => {
    const [organization, membership, employee] = await Promise.all([
      tx.get(org),
      tx.get(db.collection("users").doc(user.uid)),
      tx.get(org.collection("employees").doc(user.uid)),
    ]);

    if (
      organization.exists &&
      (organization.data().product !== "Teamly" ||
        organization.data().primaryAdminUid !== user.uid)
    )
      throw new Error("Organization ownership conflict.");

    if (membership.exists && membership.data().organizationId !== orgId)
      throw new Error("Administrator belongs to another organization.");

    if (!organization.exists) {
      tx.create(org, {
        product: "Teamly",
        name: process.env.TEAMLY_ORGANIZATION_NAME || "Teamly",
        primaryAdminUid: user.uid,
        timeZone: "Asia/Kolkata",
        workingDays: [0, 1, 2, 3, 4, 5, 6],
        revision: 0,
        createdAt: stamp,
      });
    }

    tx.set(db.collection("users").doc(user.uid), {
      organizationId: orgId,
    });

    tx.set(org.collection("employees").doc(user.uid), {
      ...(employee.data() || {}),
      uid: user.uid,
      name,
      email,
      active: true,
      role: "admin",
      departmentId: employee.data()?.departmentId || null,
      designation: employee.data()?.designation || "Administrator",
      createdAt: employee.data()?.createdAt || stamp,
      updatedAt: stamp,
    });
  });

  // Assign organization claims
  await auth.setCustomUserClaims(user.uid, {
    ...(user.customClaims || {}),
    teamlyOrganizationId: orgId,
  });

  // Update administrator credentials
  await auth.updateUser(user.uid, {
    displayName: name,
    disabled: false,
    ...(password ? { password } : {}),
  });

  // Initialize default leave types
  for (const type of [
    {
      code: "PL",
      name: "Planned leave",
      paid: true,
      yearlyQuota: 18,
    },
    {
      code: "SL",
      name: "Sick leave",
      paid: true,
      yearlyQuota: 12,
    },
    {
      code: "LWP",
      name: "Unpaid leave",
      paid: false,
      yearlyQuota: 0,
    },
  ]) {
    await db.runTransaction(async (tx) => {
      const ref = org.collection("leaveTypes").doc(type.code);

      if (!(await tx.get(ref)).exists) {
        tx.create(ref, {
          ...type,
          active: true,
          createdAt: stamp,
        });
      }
    });
  }

  console.log("\nTeamly administrator initialized successfully.");
  console.log(`Name: ${name}`);
  console.log(`Email: ${email}`);
  console.log(`Organization: ${orgId}`);
  console.log(
    password
      ? "Password: Configured successfully."
      : "Password: Use Forgot Password to configure.",
  );
  console.log("Existing organization records preserved.\n");
});
